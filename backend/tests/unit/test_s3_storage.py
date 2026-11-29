from collections.abc import Iterator

import pytest
from botocore.exceptions import ClientError
from botocore.stub import Stubber

from app.core.config import Settings
from app.storage.base import StorageObjectNotFoundError
from app.storage.s3 import S3Storage

BUCKET = "test-bucket"


@pytest.fixture
def s3_settings(settings: Settings) -> Settings:
    return settings.model_copy(
        update={
            "storage_backend": "s3",
            "s3_bucket": BUCKET,
            "s3_endpoint_url": "http://localhost:4566",
            "aws_access_key_id": "test",
            "aws_secret_access_key": "test",
        }
    )


@pytest.fixture
def storage(s3_settings: Settings) -> S3Storage:
    return S3Storage(s3_settings)


@pytest.fixture
def stubber(storage: S3Storage) -> Iterator[Stubber]:
    with Stubber(storage._client) as stub:
        yield stub
        stub.assert_no_pending_responses()


def test_endpoint_url_is_used_in_production(s3_settings: Settings) -> None:
    prod_settings = s3_settings.model_copy(
        update={"app_env": "prod", "s3_endpoint_url": "https://objects.example.com"},
    )

    assert S3Storage(prod_settings)._client.meta.endpoint_url == "https://objects.example.com"


def test_missing_bucket_is_created_before_first_upload(storage: S3Storage, stubber: Stubber) -> None:
    stubber.add_client_error("head_bucket", service_error_code="404", http_status_code=404)
    stubber.add_response("create_bucket", {}, {"Bucket": BUCKET})
    stubber.add_response(
        "put_object",
        {},
        {"Bucket": BUCKET, "Key": "a.txt", "Body": b"data", "ContentType": "text/plain"},
    )

    storage.upload(key="a.txt", data=b"data", content_type="text/plain")


def test_bucket_access_error_is_not_mistaken_for_missing_bucket(storage: S3Storage, stubber: Stubber) -> None:
    stubber.add_client_error("head_bucket", service_error_code="403", http_status_code=403)

    with pytest.raises(ClientError):
        storage.upload(key="a.txt", data=b"data", content_type="text/plain")


def test_download_of_missing_key_raises_not_found(storage: S3Storage, stubber: Stubber) -> None:
    stubber.add_response("head_bucket", {}, {"Bucket": BUCKET})
    stubber.add_client_error("get_object", service_error_code="NoSuchKey", http_status_code=404)

    with pytest.raises(StorageObjectNotFoundError):
        storage.download(key="missing.txt")


def test_presigned_url_points_to_bucket_and_key(storage: S3Storage, stubber: Stubber) -> None:
    stubber.add_response("head_bucket", {}, {"Bucket": BUCKET})

    url = storage.presigned_url(key="docs/a.txt", expires_in=60)

    assert url.startswith(f"http://localhost:4566/{BUCKET}/docs/a.txt?")
    assert "Signature=" in url
    assert "Expires=" in url
