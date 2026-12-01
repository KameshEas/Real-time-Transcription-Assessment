import pytest

from hinglish.platform.database import normalize_url


@pytest.mark.parametrize(
    ("raw", "ssl"),
    [
        ("postgresql://u:p@localhost:5432/db", None),
        ("postgresql://u:p@db.example.com:5432/db", "prefer"),  # works with and without server TLS
        ("postgresql://u:p@db.example.com:5432/db?sslmode=require", "require"),
        ("postgresql://u:p@db.example.com:5432/db?sslmode=verify-full", "verify-full"),
        ("postgresql://u:p@db.example.com:5432/db?sslmode=disable", None),
    ],
)
def test_ssl_mode(raw: str, ssl: str | None):
    url, args, _ = normalize_url(raw)
    assert url.drivername == "postgresql+asyncpg"
    assert "sslmode" not in url.query
    assert args.get("ssl") == ssl


def test_postgres_scheme_and_password_survive():
    url, _, _ = normalize_url("postgres://user.tenant:p%40ss@host:5432/postgres")
    assert (url.drivername, url.username, url.password, url.database) == (
        "postgresql+asyncpg",
        "user.tenant",
        "p@ss",
        "postgres",
    )


def test_transaction_pooler_disables_prepared_statements():
    _, args, pooled = normalize_url("postgresql://u:p@pooler.example.com:6543/postgres")
    assert pooled and args["statement_cache_size"] == 0
    assert args["prepared_statement_name_func"]() != args["prepared_statement_name_func"]()
