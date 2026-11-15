"""Parcours complet d'une journée de pressing, avec des montants vérifiés à la main."""
import os
import tempfile

os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/test.db"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

c = TestClient(app)
API = "/api/v1"
S = {}  # état partagé entre les tests (exécutés dans l'ordre)


def h(who):
    return {"Authorization": f"Bearer {S[who]}"}


def test_inscription_et_equipe():
    r = c.post(f"{API}/auth/register", json={
        "pressing_name": "Pressing Cocody", "owner_name": "Kouassi A.", "phone": "07 00 00 00 01", "password": "secret1"})
    assert r.status_code == 201, r.text
    S["owner"] = r.json()["access_token"]
    assert r.json()["user"]["phone"] == "+2250700000001"
    for name, phone, role, key in [("Yao", "0700000002", "employee", "yao"), ("Awa", "0700000003", "cashier", "awa")]:
        r = c.post(f"{API}/users", headers=h("owner"), json={"full_name": name, "phone": phone, "password": "1234", "role": role})
        assert r.status_code == 201, r.text
        S[key] = c.post(f"{API}/auth/login", json={"phone": phone, "password": "1234"}).json()["access_token"]
    assert c.post(f"{API}/auth/login", json={"phone": "0700000002", "password": "faux"}).status_code == 401
    assert c.get(f"{API}/users", headers=h("yao")).status_code == 403
    services = c.get(f"{API}/services", headers=h("yao")).json()
    S["svc"] = {s["name"]: s["id"] for s in services}
    assert len(services) >= 10


def test_commande_acompte_et_rejeu():
    assert c.post(f"{API}/cash/open", headers=h("owner"), json={"opening_float": 10000}).status_code == 201
    body = {
        "customer": {"full_name": "Amadou Diallo", "phone": "0712345678"},
        "items": [{"service_id": S["svc"]["Chemise"], "quantity": 3}, {"service_id": S["svc"]["Costume 2 pièces"]}],
        "discount": 500, "initial_payment": {"amount": 3000, "method": "especes"}, "client_uuid": "tel-yao-0001",
    }
    r = c.post(f"{API}/orders", headers=h("yao"), json=body)
    assert r.status_code == 201, r.text
    o = r.json()
    S["o1"] = o["id"]
    assert (o["subtotal"], o["total"], o["paid_amount"], o["balance"]) == (6000, 5500, 3000, 2500)
    assert o["payment_status"] == "partiel" and o["number"].endswith("-000001")
    # Même requête rejouée (coupure réseau) : pas de doublon
    again = c.post(f"{API}/orders", headers=h("yao"), json=body).json()
    assert again["id"] == o["id"] and len(again["payments"]) == 1
    # La caissière ne crée pas de commande
    assert c.post(f"{API}/orders", headers=h("awa"), json=body).status_code == 403


def test_paiements_et_retrait():
    url = f"{API}/orders/{S['o1']}"
    assert c.post(f"{url}/payments", headers=h("awa"), json={"amount": 3000, "method": "wave"}).status_code == 422
    r = c.post(f"{url}/payments", headers=h("awa"), json={"amount": 1500, "method": "wave"})
    assert r.status_code == 201 and r.json()["balance"] == 1000
    assert c.post(f"{url}/cancel", headers=h("yao"), json={"reason": "erreur"}).status_code == 403
    assert c.post(f"{url}/status", headers=h("yao"), json={"status": "pret"}).json()["status"] == "pret"
    assert c.post(f"{url}/status", headers=h("yao"), json={"status": "recu"}).status_code == 422
    assert c.post(f"{url}/status", headers=h("yao"), json={"status": "en_traitement"}).status_code == 403
    r = c.post(f"{url}/status", headers=h("yao"), json={"status": "retire"}).json()
    assert r["status"] == "retire" and r["payment_status"] == "partiel"  # retiré mais PAS soldé
    wa = c.get(f"{url}/whatsapp?event=created", headers=h("yao")).json()
    assert wa["url"].startswith("https://wa.me/2250712345678?text=") and "5 500 FCFA" in wa["message"]
    pub = c.get(f"{API}/public/orders/{r['public_token']}").json()
    assert pub["balance"] == 1000 and pub["pressing"] == "Pressing Cocody"


def test_annulation_remboursement_depense():
    robe = S["svc"]["Robe"]
    o2 = c.post(f"{API}/orders", headers=h("owner"), json={
        "customer": {"full_name": "Fatou Koné", "phone": "0505987654"},
        "items": [{"service_id": robe, "unit_price": 1500}]}).json()
    assert o2["total"] == 1500
    assert c.post(f"{API}/orders/{o2['id']}/cancel", headers=h("owner"), json={"reason": "client parti"}).json()["status"] == "annule"
    o3 = c.post(f"{API}/orders", headers=h("yao"), json={
        "customer": {"full_name": "Fatou Koné", "phone": "05 05 98 76 54"},
        "items": [{"service_id": robe}], "initial_payment": {"amount": 2000, "method": "especes"}}).json()
    assert o3["customer"]["id"] == o2["customer"]["id"]  # même numéro = même client
    url = f"{API}/orders/{o3['id']}"
    assert c.post(f"{url}/cancel", headers=h("owner"), json={"reason": "test"}).status_code == 409  # payé : rembourser d'abord
    assert c.post(f"{url}/refund", headers=h("yao"), json={"amount": 2000, "method": "especes", "reason": "tache"}).status_code == 403
    r = c.post(f"{url}/refund", headers=h("owner"), json={"amount": 2000, "method": "especes", "reason": "vêtement taché"})
    assert r.status_code == 201 and r.json()["paid_amount"] == 0
    assert c.post(f"{API}/expenses", headers=h("awa"), json={"label": "Lessive", "amount": 2000}).status_code == 201


def test_fermeture_de_caisse():
    assert "expected" not in c.get(f"{API}/cash/current", headers=h("awa")).json()  # comptage à l'aveugle
    exp = c.get(f"{API}/cash/current", headers=h("owner")).json()["expected"]
    # espèces : 10 000 fond + 3 000 + 2 000 - 2 000 remboursés - 2 000 dépense
    assert exp["especes"] == 11000 and exp["wave"] == 1500
    r = c.post(f"{API}/cash/close", headers=h("awa"), json={"declared": {"especes": 9000, "wave": 1500}})
    assert r.status_code == 200 and r.json()["gap"] == -2000


def test_mode_patron():
    assert c.get(f"{API}/dashboard/today", headers=h("yao")).status_code == 403
    d = c.get(f"{API}/dashboard/today", headers=h("owner")).json()
    assert (d["revenue"], d["orders"], d["average_basket"]) == (7500, 2, 3750)
    assert (d["collected"], d["expenses"], d["unpaid_total"]) == (4500, 2000, 3000)
    assert d["collected_by_method"]["especes"] == 3000 and d["collected_by_method"]["wave"] == 1500
    kinds = {a["type"]: a for a in d["alerts"]}
    for k in ("ecart_caisse", "annulations", "remboursements", "reductions", "prix_hors_tarif", "retraits_impayes", "impayes"):
        assert k in kinds, k
    assert kinds["ecart_caisse"]["amount"] == -2000 and "Awa" in kinds["ecart_caisse"]["message"]
    assert c.get(f"{API}/dashboard/revenue?days=7", headers=h("owner")).json()[-1]["revenue"] == 7500
    team = {t["name"]: t for t in c.get(f"{API}/dashboard/team", headers=h("owner")).json()}
    assert team["Yao"]["orders"] == 2 and team["Yao"]["collected"] == 5000 and team["Awa"]["collected"] == 1500
    assert c.get(f"{API}/audit-logs", headers=h("yao")).status_code == 403
    actions = [l["action"] for l in c.get(f"{API}/audit-logs", headers=h("owner")).json()]
    for a in ("commande_creee", "paiement_enregistre", "reduction", "commande_annulee", "remboursement",
              "retrait_avec_impaye", "caisse_fermee", "prix_hors_tarif"):
        assert a in actions, a
    cust = {x["full_name"]: x for x in c.get(f"{API}/customers", headers=h("owner")).json()}
    assert cust["Amadou Diallo"]["unpaid"] == 1000 and cust["Fatou Koné"]["orders_count"] == 1


def test_cloisonnement_entre_pressings():
    r = c.post(f"{API}/auth/register", json={
        "pressing_name": "Pressing Yopougon", "owner_name": "Autre Patron", "phone": "0100000009", "password": "secret2"})
    S["other"] = r.json()["access_token"]
    assert c.get(f"{API}/orders", headers=h("other")).json() == []
    assert c.get(f"{API}/orders/{S['o1']}", headers=h("other")).status_code == 404
    assert c.post(f"{API}/orders/{S['o1']}/payments", headers=h("other"), json={"amount": 100, "method": "wave"}).status_code == 404
    assert c.get(f"{API}/customers", headers=h("other")).json() == []
    assert c.get(f"{API}/dashboard/today", headers=h("other")).json()["revenue"] == 0
    # un service d'un autre pressing ne peut pas être utilisé dans une commande
    r = c.post(f"{API}/orders", headers=h("other"), json={
        "customer": {"full_name": "X", "phone": "0102030405"}, "items": [{"service_id": S["svc"]["Chemise"]}]})
    assert r.status_code == 404
    assert c.get(f"{API}/orders").status_code == 401


def test_mots_de_passe():
    # changement par l'utilisateur lui-même
    assert c.post(f"{API}/auth/change-password", headers=h("yao"), json={"current_password": "faux", "new_password": "nouveau1"}).status_code == 400
    assert c.post(f"{API}/auth/change-password", headers=h("yao"), json={"current_password": "1234", "new_password": "nouveau1"}).status_code == 204
    assert c.post(f"{API}/auth/login", json={"phone": "0700000002", "password": "1234"}).status_code == 401
    assert c.post(f"{API}/auth/login", json={"phone": "0700000002", "password": "nouveau1"}).status_code == 200
    # code de secours : réservé au propriétaire, usage unique
    assert c.post(f"{API}/auth/recovery-code", headers=h("yao")).status_code == 403
    code = c.post(f"{API}/auth/recovery-code", headers=h("owner")).json()["recovery_code"]
    assert len(code) == 14 and c.get(f"{API}/auth/me", headers=h("owner")).json()["has_recovery_code"] is True
    bad = {"phone": "0700000001", "recovery_code": "AAAA-AAAA-AAAA", "new_password": "secret9"}
    assert c.post(f"{API}/auth/reset-password", json=bad).status_code == 400
    good = {**bad, "recovery_code": code.lower().replace("-", " ")}  # saisie approximative acceptée
    assert c.post(f"{API}/auth/reset-password", json=good).status_code == 204
    assert c.post(f"{API}/auth/reset-password", json=good).status_code == 400  # déjà utilisé
    assert c.post(f"{API}/auth/login", json={"phone": "0700000001", "password": "secret9"}).status_code == 200
    assert c.post(f"{API}/auth/login", json={"phone": "0700000001", "password": "secret1"}).status_code == 401
    # tarifs
    r = c.post(f"{API}/services", headers=h("owner"), json={"name": "Chaussures", "price": 1500})
    sid = r.json()["id"]
    assert c.post(f"{API}/services", headers=h("yao"), json={"name": "X", "price": 1}).status_code == 403
    assert c.patch(f"{API}/services/{sid}", headers=h("owner"), json={"price": 2000, "is_active": False}).json()["price"] == 2000
    assert sid not in [x["id"] for x in c.get(f"{API}/services", headers=h("owner")).json()]
    assert sid in [x["id"] for x in c.get(f"{API}/services?include_inactive=true", headers=h("owner")).json()]
