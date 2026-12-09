# Data

| File | What | Source | Terms |
|---|---|---|---|
| `counts_114th_2022.json` | 15-minute turning-movement counts at 114th Ave NE / Kirkland Way & NE 85th St, Thu 3 Nov 2022, AM and PM | City of Kirkland, [Intersection Turning Movement Counts 2022-23](https://www.kirklandwa.gov/files/sharedassets/public/v/2/public-works/intersection-turning-movement-counts-2022-23.pdf) (Traffic Count Consultants, Inc.) | Public record published by the City; transcribed here |
| `counts_120th_2022.json` | In/out flows at 120th Ave NE & NE 85th St, same day | City of Kirkland, same report | Public record published by the City; transcribed here |
| `wsdot_ramps_2022.json` | Peak-hour volumes of every I-405 ramp at exit 18 (NE 85th St) | WSDOT, [Ramp & Roadway Report 2022](https://wsdot.wa.gov/about/transportation-data/travel-data/ramp-roadway-report) | Public report published by WSDOT; read from the drawing by eye |
| `catalog/wa.json` | Every roundabout in Washington: position, size, legs | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/): attribute, and share derived databases alike |
| `catalog/cities-wa.json`, `catalog/zip-wa.json` | Places and ZIP code centroids | OpenStreetMap (ODbL) and US Census Bureau (public domain) | as above |
| `calibration.txt` | Output of `tools/calibrate.mjs`: simulated entry capacity against HCM 6 | this project | MIT |

`tools/gen_counts.mjs` turns the counts into `sim/src/counts.js`; `tools/catalog.mjs` rebuilds the catalog from OpenStreetMap and the Census.

The counts are one Thursday in November 2022, before construction changed the junction. Treat them as the demand the designs are compared on, not as today's traffic.
