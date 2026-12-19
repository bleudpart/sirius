import { compressPhoto } from "./haccpPhotoCompress";

let originalBitmap, canvas, close;
beforeEach(() => {
  originalBitmap = global.createImageBitmap;
  close = jest.fn();
  global.createImageBitmap = jest.fn(async () => ({ width: 4032, height: 3024, close }));
  canvas = {
    getContext: jest.fn(() => ({ fillRect: jest.fn(), drawImage: jest.fn() })),
    toBlob: jest.fn((callback) => callback(new Blob(["compressed"], { type: "image/jpeg" }))),
  };
  jest.spyOn(document, "createElement").mockReturnValue(canvas);
});
afterEach(() => {
  global.createImageBitmap = originalBitmap;
  jest.restoreAllMocks();
});

test("conserve les octets et la résolution d'une photo compatible dans les limites", async () => {
  const photo = new File(["original"], "photo.jpg", { type: "image/jpeg" });
  expect(await compressPhoto(photo)).toBe(photo);
  expect(document.createElement).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalled();
});

test("respecte les limites exactes de taille et de pixels de l'API", async () => {
  const photo = new File(["original"], "photo.jpg", { type: "image/jpeg" });
  Object.defineProperty(photo, "size", { value: 20 * 1024 * 1024 });
  global.createImageBitmap.mockResolvedValue({ width: 5000, height: 5000, close });
  expect(await compressPhoto(photo)).toBe(photo);

  global.createImageBitmap.mockResolvedValue({ width: 5001, height: 5000, close });
  expect(await compressPhoto(photo)).not.toBe(photo);
  expect([canvas.width, canvas.height]).toEqual([4000, 3999]);
});

test("réduit une image trop grande sans l'écraser à 1200 pixels", async () => {
  global.createImageBitmap.mockResolvedValue({ width: 8000, height: 6000, close });
  const photo = new File(["original"], "photo.jpg", { type: "image/jpeg" });
  const result = await compressPhoto(photo);
  expect(result.type).toBe("image/jpeg");
  expect([canvas.width, canvas.height]).toEqual([4000, 3000]);
  expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), "image/jpeg", 0.94);
  expect(close).toHaveBeenCalled();
});

test("réessaie une compression limitée puis refuse si la photo dépasse encore 20 Mo", async () => {
  const oversized = { size: 20 * 1024 * 1024 + 1, type: "image/jpeg" };
  canvas.toBlob.mockImplementation((callback) => callback(oversized));
  const photo = new File(["original"], "photo.heic", { type: "image/heic" });
  await expect(compressPhoto(photo)).rejects.toThrow("20 Mo");
  expect(canvas.toBlob.mock.calls.map((call) => call[2])).toEqual([0.94, 0.85]);
  expect(close).toHaveBeenCalled();
});
