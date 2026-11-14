from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .core import CORS_ORIGINS, engine
from .models import Base
from .routers import auth, cash, catalog, dashboard, orders

# MVP : création directe des tables. À remplacer par Alembic avant la première vraie mise en production.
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
