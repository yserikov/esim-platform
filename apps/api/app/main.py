import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

import httpx
from fastapi import FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.responses import JSONResponse

from app.admin_auth import router as admin_auth_router
from app.admin_data import router as admin_data_router
from app.admin_loyalty import router as admin_loyalty_router
from app.banners import admin_router as admin_banners_router, public_router as home_banners_router
from app.coverage import router as coverage_router
from app.support import router as support_router
from app.auth import AuthError, AuthService, router as auth_router
from app.catalog import CatalogService
from app.checkout import router as checkout_router
from app.config import Settings
from app.models import CatalogCategoriesResponse, CatalogTariffsResponse
from app.provider import CatalogError
from app.orders import OrdersService

logger = logging.getLogger(__name__)


def create_app(
    settings: Settings | None = None,
    provider_transport: httpx.AsyncBaseTransport | None = None,
    auth_mailer=None,
    auth_clock=None,
) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        async with httpx.AsyncClient(
            base_url=str(settings.esim_provider_base_url),
            timeout=settings.esim_request_timeout_seconds,
            follow_redirects=False,
            transport=provider_transport,
        ) as client:
            application.state.catalog = CatalogService(client, settings)
            application.state.orders = OrdersService(client, settings, clock=auth_clock)
            if not catalog_configured():
                logger.warning("Provider keys are not configured; catalog will return 503")
            worker = None
            if application.state.orders.cashback is not None:
                worker = asyncio.create_task(application.state.orders.reconcile_cashback(application.state.auth))
            try:
                yield
            finally:
                if worker is not None:
                    worker.cancel()
                    with suppress(asyncio.CancelledError):
                        await worker

    def catalog_configured() -> bool:
        return bool(settings.esim_partner_token.get_secret_value().strip() and settings.esim_publishable_key.get_secret_value().strip())

    application = FastAPI(title="ТурСим API", version="0.1.0", lifespan=lifespan)
    application.state.auth = AuthService(settings, mailer=auth_mailer, clock=auth_clock)
    application.include_router(auth_router)
    application.include_router(admin_auth_router)
    application.include_router(admin_data_router)
    application.include_router(admin_loyalty_router)
    application.include_router(admin_banners_router)
    application.include_router(home_banners_router)
    application.include_router(support_router)
    application.include_router(coverage_router)
    application.include_router(checkout_router)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.api_cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Accept", "Content-Type", "Authorization"],
    )

    @application.exception_handler(AuthError)
    async def auth_error_handler(request: Request, error: AuthError):
        headers = {"Cache-Control": "no-store"}
        content = {"error": {"code": error.code, "message": error.message}}
        if error.retry_after:
            headers["Retry-After"] = str(error.retry_after)
            content["error"]["retry_after_seconds"] = error.retry_after
        return JSONResponse(status_code=error.status, content=content, headers=headers)

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, error: RequestValidationError):
        if request.url.path.startswith("/api/admin/banners"):
            return JSONResponse(status_code=422, content={"error": {"code": "invalid_banner", "message": "Проверьте поля баннера, HTTPS-ссылку и период показа."}}, headers={"Cache-Control": "no-store"})
        if request.url.path.startswith(("/api/checkout/", "/api/orders")):
            return JSONResponse(status_code=422, content={"error": {"code": "invalid_checkout_request", "message": "Проверьте данные заказа."}}, headers={"Cache-Control": "no-store"})
        if request.url.path.startswith("/api/admin/users/") and "/support" in request.url.path:
            return JSONResponse(status_code=422, content={"error": {"code": "invalid_support_message", "message": "Введите сообщение до 2000 символов или прикрепите допустимое изображение."}}, headers={"Cache-Control": "no-store"})
        if request.url.path.startswith(("/api/auth/", "/api/admin/auth/", "/api/me/profile", "/api/me/coverage-subscriptions", "/api/support/")):
            # Default validation details echo request input, including verification codes.
            return JSONResponse(status_code=422, content={"error": {"code": "invalid_auth_request", "message": "Проверьте введённые данные."}}, headers={"Cache-Control": "no-store"})
        return await request_validation_exception_handler(request, error)

    @application.exception_handler(CatalogError)
    async def catalog_error_handler(request: Request, error: CatalogError):
        logger.warning("Catalog request failed: %s", error.code)
        return JSONResponse(
            status_code=error.status_code,
            content={"error": {"code": error.code, "message": error.message}},
            headers={"Cache-Control": "no-store"},
        )

    @application.get("/health", tags=["health"])
    async def health():
        return {
            "status": "ok",
            "catalog_configured": catalog_configured(),
        }

    @application.get("/api/app-status", tags=["health"])
    async def app_status(
        platform: Literal["ios", "android", "web"],
        version: Annotated[str, Query(pattern=r"^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$")],
    ):
        headers = {"Cache-Control": "no-store"}
        minimum, store = {
            "ios": (settings.app_minimum_ios_version, settings.app_ios_store_url),
            "android": (settings.app_minimum_android_version, settings.app_android_store_url),
            "web": (None, None),
        }[platform]
        if minimum and tuple(map(int, version.split("."))) < tuple(map(int, minimum.split("."))):
            return JSONResponse({"status": "update_required", "store_url": str(store)}, status_code=426, headers=headers)
        until = settings.app_maintenance_until
        if settings.app_maintenance and (until is None or until > datetime.now(timezone.utc)):
            return JSONResponse({"status": "maintenance", "until": until.isoformat() if until else None}, status_code=503, headers=headers)
        return JSONResponse({"status": "ok"}, headers=headers)

    @application.get(
        "/api/catalog/categories",
        response_model=CatalogCategoriesResponse,
        tags=["catalog"],
        summary="Категории и страны из SDK-каталога",
        description="Сервер получает ClientToken и загружает GET /v1/sdk/esims; ключи и токен клиенту не передаются.",
    )
    async def categories(request: Request) -> CatalogCategoriesResponse:
        return await request.app.state.catalog.get_categories()

    @application.get(
        "/api/catalog/esims/{esim_id}/tariffs",
        response_model=CatalogTariffsResponse,
        tags=["catalog"],
        summary="Тарифы выбранного направления из SDK",
    )
    async def tariffs(esim_id: UUID, request: Request) -> CatalogTariffsResponse:
        return await request.app.state.catalog.get_tariffs(str(esim_id))

    return application


app = create_app()
