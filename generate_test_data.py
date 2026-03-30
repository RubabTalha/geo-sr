import numpy as np
import rasterio
from rasterio.transform import from_origin
from rasterio.crs import CRS
import os

OUTPUT_DIR = "."

def create_test_data():
    width = 500
    height = 500
    bands = 3
    dtype = np.uint16

    pixel_res = 10 
    x_origin = 500000.0 
    y_origin = 6000000.0 

    transform = from_origin(x_origin, y_origin, pixel_res, pixel_res)
    crs = CRS.from_epsg(32633)

    print("Generating synthetic 5km x 5km imagery...")
    img = np.zeros((bands, height, width), dtype=dtype)
    img[:, :, :] = 3000

    for i in range(width):
        y = int(i * (height / width))
        if 0 <= y < height:
            img[:, y-2:y+2, i-2:i+2] = 12000

    cy, cx, r = 250, 150, 60
    Y, X = np.ogrid[:height, :width]
    mask = (X - cx)**2 + (Y - cy)**2 <= r**2
    img[:, mask] = 600

    img[:, 100:120, 350:380] = 15000
    img[:, 200:230, 400:420] = 15000

    noise = np.random.randint(-200, 200, (bands, height, width), dtype=np.int16)
    img = img.astype(np.int16) + noise
    img = np.clip(img, 0, 65535).astype(dtype)

    tif_path = os.path.join(OUTPUT_DIR, "test_area.tif")
    
    print(f"Writing {tif_path}...")
    with rasterio.open(
        tif_path,
        'w',
        driver='GTiff',
        height=height,
        width=width,
        count=bands,
        dtype=dtype,
        crs=crs,
        transform=transform
    ) as dst:
        dst.write(img)

    # Generate .tfw (World File)
    tfw_path = os.path.join(OUTPUT_DIR, "test_area.tfw")
    print(f"Writing {tfw_path}...")
    with open(tfw_path, 'w') as f:
        f.write(f"{transform.a}\n")
        f.write(f"{transform.b}\n")
        f.write(f"{transform.c}\n")
        f.write(f"{transform.e}\n")
        f.write(f"{transform.c + transform.a / 2.0}\n")
        f.write(f"{transform.f + transform.e / 2.0}\n")

    print("\n--- SUCCESS ---")
    print(f"Generated test files in: {OUTPUT_DIR}")
    print(f"  1. test_area.tif       (Uncompressed 16-bit GeoTIFF)")
    print(f"  2. test_area.tfw       (World file)")

if __name__ == "__main__":
    create_test_data()