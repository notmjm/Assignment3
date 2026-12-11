from datetime import date, timedelta
from pathlib import Path
import csv

from astral import LocationInfo
from astral.sun import sun


BASE_DIR = Path(__file__).resolve().parent.parent
OUTPUT = BASE_DIR / "data" / "processed" / "sunset_times.csv"

START_YEAR = 2021
END_YEAR = 2025

# Approximate coordinates for New York City
nyc = LocationInfo(
    name="New York City",
    region="New York",
    timezone="America/New_York",
    latitude=40.7128,
    longitude=-74.0060
)


def main():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)

    current = date(START_YEAR, 1, 1)
    last = date(END_YEAR, 12, 31)

    rows = []

    while current <= last:
        solar = sun(
            nyc.observer,
            date=current,
            tzinfo=nyc.tzinfo
        )

        sunrise = solar["sunrise"]
        sunset = solar["sunset"]

        rows.append({
            "date": current.isoformat(),
            "sunrise": sunrise.strftime("%H:%M:%S"),
            "sunset": sunset.strftime("%H:%M:%S"),
            "sunrise_hour": round(
                sunrise.hour + sunrise.minute / 60
                + sunrise.second / 3600, 4
            ),
            "sunset_hour": round(
                sunset.hour + sunset.minute / 60
                + sunset.second / 3600, 4
            ),
            "daylight_hours": round(
                (sunset - sunrise).total_seconds() / 3600,
                4
            )
        })

        current += timedelta(days=1)

    with open(OUTPUT, "w", newline="") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=rows[0].keys()
        )
        writer.writeheader()
        writer.writerows(rows)

    print(f"Saved {len(rows):,} days to {OUTPUT}")
    print("\nSample rows around fall DST 2025:")

    for row in rows:
        if "2025-10-31" <= row["date"] <= "2025-11-04":
            print(
                row["date"],
                "Sunrise:", row["sunrise"],
                "Sunset:", row["sunset"]
            )


if __name__ == "__main__":
    main()
