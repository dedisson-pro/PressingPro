import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .core import CORS_ORIGINS, engine
from .models import Base
from .routers import auth, cash, catalog, dashboard, orders

# En local, les tables sont créées au démarrage. En production (AUTO_CREATE_TABLES=0),
# le schéma est géré côté Supabase : voir supabase/schema.sql.
if os.getenv("AUTO_CREATE_TABLES", "1") == "1":
    Base.metadata.create_all(engine)

app = FastAPI(
    title="PRESSING PRO API",
    version="0.1.0",
    description="Une seule API pour le Web, le Mobile et le Desktop.",
)
app.add_middleware(
    CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=True,
    allow_methods=["*"], allow_headers=["*"],
)

for module in (auth, catalog, orders, cash, dashboard):
    app.include_router(module.router, prefix="/api/v1")


@app.get("/health", tags=["système"])
def health():
    return {"status": "ok"}
