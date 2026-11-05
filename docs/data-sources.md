# Yerevan starter facility locations

Reviewed and retrieved on **2026-11-05**. Each facility's official contact page
was checked against an OpenStreetMap-derived location. Coordinates are
approximate building or site points and may differ from an entrance.

| Facility | Name and address source | Coordinates and source |
| --- | --- | --- |
| Nairi Medical Center | [Official contact page](https://nairimed.com/index.php/en/contacts) | 40.18382, 44.49897 · [OSM way 48360255](https://www.openstreetmap.org/way/48360255) · [map point](https://mapcarta.com/W48360255) |
| Erebuni Medical Center | [Official contact page](https://www.erebunimed.com/eng/contact-us/) | 40.13062, 44.52336 · [OSM way 49449971](https://www.openstreetmap.org/way/49449971) · [map point](https://mapcarta.com/W49449971) |
| Astghik Medical Center | [Official contact page](https://admin.mcastghik.com/eng/contact-us/) | 40.17227, 44.46491 · [OSM node 4089957318](https://www.openstreetmap.org/node/4089957318) · [map point](https://mapcarta.com/N4089957318) |
| Armenia Medical Center | [Official contact page](https://www.armeniamedicalcenter.am/eng/contact) | 40.20742, 44.47846 · [OSM way 49835033](https://www.openstreetmap.org/way/49835033) · [map point](https://mapcarta.com/W49835033) |
| Muratsan University Hospital | [Official contact page](https://muratsan.am/contact-us/) | 40.14896, 44.51545 · [OSM way 132922360](https://www.openstreetmap.org/way/132922360) · [map point](https://mapcarta.com/W132922360) |

Location data derived from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under the Open Database License. Keep this attribution with redistributed location
data and display the source on the map.

## Import and publication

Run [the seed](../database/seeds/yerevan_facilities.sql) as a database owner after
reviewing the name, address, and coordinates against both sources. Publish only
the individually reviewed locations the project owner has approved. The script
validates the seed, uses fixed UUIDs, skips matching IDs or normalized
name/address pairs, and reports imported, skipped, and rejected rows. It leaves
existing records in place.

Facility `verified` status indicates directory publication of a reviewed
location. Accessibility remains unknown until separately documented. This seed
does not write accessibility features, ratings, or reports.
