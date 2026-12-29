
from flask import Flask, render_template, jsonify, request, send_file
import requests
import os
import asyncio
import websockets
import json
import gtfs_kit as gk
import tempfile
import shutil

from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)

SWIFTLY_API_KEY = os.getenv("SWIFTLY_API_KEY")

# Direct URL to the static GTFS ZIP
GTFS_URL = os.getenv("GTFS_URL")


# ==============================
# HOME PAGE
# ==============================

@app.route("/")
def home():
    return render_template("index.html")


# ==============================
# WIDGETS
# ==============================

@app.route("/widgets")
def widgets():
    return render_template("widgets.html")


# ==============================
# ABOUT
# ==============================

@app.route("/test")
def about():
    return render_template("test.html")


# ==============================
# CONTACT
# ==============================

@app.route("/legacy/contact")
def contact():
    return render_template("contact.html")


# ==============================
# MAP
# ==============================

@app.route("/map")
def map():
    return render_template("map.html")


# ==============================
# BIKES
# ==============================

@app.route("/bikes")
def bikes_page():

    url = "https://bts-status.bicycletransit.workers.dev/lax"

    headers = {
        "Accept": "application/json"
    }

    try:
        response = requests.get(
            url,
            headers=headers,
            timeout=15
        )

        response.raise_for_status()

        data = response.json()

    except requests.RequestException as e:
        return f"<h1>Error fetching data: {e}</h1>"

    return render_template(
        "bikes.html",
        stations=data["features"]
    )


# ==============================
# INDIVIDUAL STATION PAGE
# ==============================

@app.route("/station/<int:stop_id>")
def station_departures(stop_id):

    try:
        routes_response = requests.get(
            "https://api.metro.net/LACMTA_Rail/route_overview",
            timeout=15
        )

        routes_response.raise_for_status()

        routes = routes_response.json()

        url = (
            "https://api.goswift.ly/real-time/lametro-rail/"
            f"predictions?stop={stop_id}"
        )

        response = requests.get(
            url,
            headers={
                "Authorization": SWIFTLY_API_KEY
            },
            timeout=15
        )

        response.raise_for_status()

        data = response.json()

    except requests.RequestException as e:
        return f"<h1>Error fetching departure data: {e}</h1>"

    return render_template(
        "station.html",
        routes=routes,
        stop_id=stop_id,
        data=data
    )


# ==============================
# SWIFTLY DEPARTURES API
# ==============================

@app.route("/api/departures")
def api_departures():

    stop_id = request.args.get("stop")

    if not stop_id:
        return jsonify({
            "error": "Missing stop ID"
        }), 400

    if not SWIFTLY_API_KEY:
        return jsonify({
            "error": "Swiftly API key is not configured"
        }), 500

    url = (
        "https://api.goswift.ly/real-time/lametro-rail/"
        f"predictions?stop={stop_id}"
    )

    try:
        response = requests.get(
            url,
            headers={
                "Authorization": SWIFTLY_API_KEY
            },
            timeout=15
        )

        response.raise_for_status()

        return jsonify(response.json())

    except requests.RequestException as e:

        app.logger.error(
            f"Swiftly API error: {e}"
        )

        return jsonify({
            "error": "Unable to retrieve departures"
        }), 502


# ==============================
# STATIC GTFS DOWNLOAD
# ==============================

@app.route("/api/gtfs/download")
def download_gtfs():

    if not GTFS_URL:
        return jsonify({
            "error": "GTFS_URL is not configured"
        }), 500

    temp_dir = tempfile.mkdtemp()

    output_path = os.path.join(
        temp_dir,
        "lametro_gtfs.zip"
    )

    try:

        # Load the static GTFS feed using GTFS Kit
        feed = gk.read_feed(
            GTFS_URL,
            dist_units="mi"
        )

        # Write the feed to a ZIP archive
        feed.to_file(output_path)

        # Send the generated ZIP to the browser
        response = send_file(
            output_path,
            mimetype="application/zip",
            as_attachment=True,
            download_name="lametro_gtfs.zip"
        )

        # Remove temporary files after download
        response.call_on_close(
            lambda: shutil.rmtree(
                temp_dir,
                ignore_errors=True
            )
        )

        return response

    except Exception as e:

        shutil.rmtree(
            temp_dir,
            ignore_errors=True
        )

        app.logger.exception(
            "GTFS download error"
        )

        return jsonify({
            "error": str(e)
        }), 500


# ==============================
# STATIC GTFS INFORMATION
# ==============================

@app.route("/api/gtfs/info")
def gtfs_info():

    if not GTFS_URL:
        return jsonify({
            "error": "GTFS_URL is not configured"
        }), 500

    try:

        feed = gk.read_feed(
            GTFS_URL,
            dist_units="mi"
        )

        return jsonify({

            "agency_count": len(feed.agency),

            "route_count": len(feed.routes),

            "stop_count": len(feed.stops),

            "trip_count": len(feed.trips),

            "calendar_count": (
                len(feed.calendar)
                if feed.calendar is not None
                else 0
            )

        })

    except Exception as e:

        app.logger.exception(
            "GTFS information error"
        )

        return jsonify({
            "error": str(e)
        }), 500


# ==============================
# METRO VEHICLE POSITIONS
# ==============================

@app.route("/api/metro", methods=["GET"])
def metro_one_ping():

    async def one_msg():

        url = (
            "wss://api.metro.net/ws/"
            "LACMTA_Rail/vehicle_positions"
        )

        async with websockets.connect(url) as ws:

            msg = await ws.recv()

            return json.loads(msg)

    try:

        data = asyncio.run(one_msg())

        return jsonify(data)

    except Exception as e:

        return jsonify({
            "error": str(e)
        }), 500


# ==============================
# RUN
# ==============================

if __name__ == "__main__":

    app.run(
        debug=True,
        port=5050
    )
