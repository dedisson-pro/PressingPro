# PRESSING PRO

- `backend/` — API FastAPI (voir son README)
- `web/` — application Next.js (voir son README)

Lancer les deux, dans deux terminaux :

```bash
cd backend && pip install -r requirements-dev.txt && uvicorn app.main:app --reload
cd web && npm install && npm run dev
```
