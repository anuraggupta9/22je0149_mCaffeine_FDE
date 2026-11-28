from fastapi import APIRouter

from app.api.v1 import auth, health, uploads, purchase_orders

api_router = APIRouter()

api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(uploads.router)
api_router.include_router(purchase_orders.router)
