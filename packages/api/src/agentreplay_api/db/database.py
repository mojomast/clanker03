from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from agentreplay_api.config import settings

engine = create_async_engine(
    settings.database_url,
    pool_size=settings.database_pool_size,
    max_overflow=settings.database_max_overflow,
    pool_timeout=settings.database_pool_timeout,
    echo=settings.debug,
)

async_session_maker = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Database:
    def __init__(self):
        self._engine = engine
        self._session_maker = async_session_maker

    async def connect(self) -> None:
        async with self._engine.begin() as conn:
            await conn.execute("SELECT 1")

    async def disconnect(self) -> None:
        await self._engine.dispose()

    def session(self) -> AsyncSession:
        return self._session_maker()


database = Database()
