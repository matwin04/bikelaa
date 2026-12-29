
import requests
from pathlib import Path

URL = "https://gitlab.com/LACMTA/gtfs_rail/raw/master/gtfs_rail.zip"

DATA_DIR = Path("data/gtfs")
DATA_DIR.mkdir(parents=True, exist_ok=True)

FILE = DATA_DIR / "lametro_rail.zip"

response = requests.get(URL, timeout=60)
response.raise_for_status()

FILE.write_bytes(response.content)

print(f"Downloaded GTFS: {FILE}")
