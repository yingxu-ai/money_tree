import traceback

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core import codes
from app.core.exceptions import AppException
from app.core.logging import get_logger
from app.core.response import error, get_trace_id


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppException)
    async def app_exception_handler(request: Request, exc: AppException):
        trace_id = get_trace_id(request)
        get_logger("app.error", trace_id).warning("AppException code=%s msg=%s", exc.code, exc.message)
        return JSONResponse(status_code=200, content=error(exc.code, exc.message, trace_id))

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        trace_id = get_trace_id(request)
        detail = "; ".join(
            f"{'.'.join(str(p) for p in err.get('loc', []))}: {err.get('msg')}"
            for err in exc.errors()
        )
        message = detail or codes.DEFAULT_MESSAGES[codes.VALIDATION_ERROR]
        get_logger("app.error", trace_id).warning("ValidationError: %s", message)
        return JSONResponse(
            status_code=200,
            content=error(codes.VALIDATION_ERROR, message, trace_id),
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException):
        trace_id = get_trace_id(request)
        code_map = {
            401: codes.AUTH_FAILED,
            403: codes.PERMISSION_DENIED,
            404: codes.RESOURCE_NOT_FOUND,
        }
        code = code_map.get(exc.status_code, codes.GENERAL_ERROR)
        return JSONResponse(
            status_code=200,
            content=error(code, str(exc.detail), trace_id),
        )

    @app.exception_handler(SQLAlchemyError)
    async def sqlalchemy_exception_handler(request: Request, exc: SQLAlchemyError):
        """数据库异常：详情只写日志，前端仅见通用文案。"""
        trace_id = get_trace_id(request)
        get_logger("app.error", trace_id).error(
            "Database error: %s\n%s", exc, traceback.format_exc()
        )
        return JSONResponse(
            status_code=200,
            content=error(
                codes.DATABASE_ERROR,
                codes.DEFAULT_MESSAGES[codes.DATABASE_ERROR],
                trace_id,
            ),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        """未捕获异常：堆栈只进日志，响应不回传内部细节（含 SQL）。"""
        trace_id = get_trace_id(request)
        get_logger("app.error", trace_id).error(
            "Unhandled exception: %s\n%s", exc, traceback.format_exc()
        )
        return JSONResponse(
            status_code=200,
            content=error(
                codes.GENERAL_ERROR,
                codes.DEFAULT_MESSAGES[codes.GENERAL_ERROR],
                trace_id,
            ),
        )
