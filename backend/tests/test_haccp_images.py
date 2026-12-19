import asyncio
import io
from unittest.mock import AsyncMock

import pytest
from PIL import Image

import services.haccp_vision as vision
from services.haccp_images import ImageValidationError, prepare_image_for_vision


def image_bytes(fmt, orientation=None):
    image = Image.new("RGB", (4, 2), "white")
    image.putpixel((0, 0), (255, 0, 0))
    exif = Image.Exif()
    if orientation is not None:
        exif[274] = orientation
    output = io.BytesIO()
    image.save(output, format=fmt, exif=exif)
    return output.getvalue()


@pytest.mark.parametrize(("fmt", "mime"), [("PNG", "image/png"), ("JPEG", "image/jpeg"), ("WEBP", "image/webp")])
def test_images_without_rotation_are_passed_through_exactly(fmt, mime):
    original = image_bytes(fmt)
    assert prepare_image_for_vision(original, mime) == original


@pytest.mark.parametrize(("fmt", "mime"), [("PNG", "image/png"), ("JPEG", "image/jpeg"), ("WEBP", "image/webp")])
def test_exif_orientation_is_applied_to_the_vision_copy(fmt, mime):
    original = image_bytes(fmt, 6)
    prepared = prepare_image_for_vision(original, mime)
    with Image.open(io.BytesIO(original)) as source, Image.open(io.BytesIO(prepared)) as result:
        assert source.size == (4, 2)
        assert source.getexif().get(274) == 6
        assert result.size == (2, 4)
        assert result.format == fmt
        assert result.getexif().get(274, 1) == 1
        if fmt == "PNG":
            assert result.getpixel((1, 0)) == (255, 0, 0)


@pytest.mark.parametrize(("orientation", "size", "red_pixel"), [
    (3, (4, 2), (3, 1)),
    (8, (2, 4), (0, 3)),
])
def test_other_phone_orientations_are_applied(orientation, size, red_pixel):
    with Image.open(io.BytesIO(prepare_image_for_vision(image_bytes("PNG", orientation), "image/png"))) as result:
        assert result.size == size
        assert result.getpixel(red_pixel) == (255, 0, 0)


def test_invalid_image_is_rejected_without_being_sent():
    with pytest.raises(ImageValidationError):
        prepare_image_for_vision(b"not an image", "image/png")


def test_gemini_receives_oriented_image_for_any_document(monkeypatch):
    original = image_bytes("PNG", 6)
    provider = AsyncMock(return_value={"result": "ok"})
    monkeypatch.setattr(vision, "vision_provider", lambda: ("gemini", "test-key"))
    monkeypatch.setattr(vision, "_gemini_document_vision", provider)
    result = asyncio.run(vision.demander_document_vision(
        original, "image/png", system_prompt="test", schema={"type": "object"},
        instruction="Lire le document",
    ))
    assert result == {"result": "ok"}
    sent = provider.await_args.args[1]
    with Image.open(io.BytesIO(sent)) as image:
        assert image.size == (2, 4)
        assert image.getexif().get(274, 1) == 1


def test_unreadable_image_is_not_sent_to_the_provider(monkeypatch):
    provider = AsyncMock()
    monkeypatch.setattr(vision, "vision_provider", lambda: ("gemini", "test-key"))
    monkeypatch.setattr(vision, "_gemini_document_vision", provider)
    with pytest.raises(vision.VisionAnalysisError):
        asyncio.run(vision.demander_document_vision(
            b"invalid", "image/png", system_prompt="test", schema={"type": "object"},
        ))
    provider.assert_not_awaited()
