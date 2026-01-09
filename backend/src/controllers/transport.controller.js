import axios from "axios";

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const OSRM = "https://router.project-osrm.org/route/v1/driving";

export const calculateTransport = async (req, res) => {
  try {
    const { from, to } = req.body;
    if (!from || !to) {
      return res.status(400).json({ message: "From and To required" });
    }

    // 🔹 Geocode (OpenStreetMap – FREE)
    const geocode = async (place) => {
      const { data } = await axios.get(NOMINATIM, {
        params: {
          q: place,
          format: "json",
          limit: 1,
          countrycodes: "in",
        },
        headers: {
          "User-Agent": "teja-transport-app",
        },
      });

      if (!data.length) {
        throw new Error(`Location not found: ${place}`);
      }

      return [Number(data[0].lon), Number(data[0].lat)];
    };

    const start = await geocode(from);
    const end = await geocode(to);

    // 🔹 OSRM Route (FREE, NO KEY)
    const url = `${OSRM}/${start.join(",")};${end.join(",")}?overview=full&geometries=geojson`;

    const { data } = await axios.get(url);

    if (!data.routes || !data.routes.length) {
      return res.status(400).json({
        message: "No driving route found",
      });
    }

    const route = data.routes[0];

    const result = {
      mode: "driving",
      distance: route.distance / 1000, // km
      time: Math.round(route.duration / 60), // minutes
      fare: Math.round((route.distance / 1000) * 15),
      best: true,
      geometry: route.geometry,
    };

    res.json([result]);
  } catch (err) {
    console.error("Transport error:", err.message);
    res.status(500).json({ message: err.message });
  }
};
