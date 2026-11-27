# Microsoft ML building heights — evaluation

Compared 98 OSM buildings that have a `height` or `building:levels` tag with the area-weighted Microsoft ML height of overlapping footprints.

- Median error (ML − reference): **-3.3 m**; mean absolute error 7.0 m.
- Buildings < 15 m: n=70, median absolute error 3.0 m.
- Buildings ≥ 15 m: n=28, median absolute error 8.1 m (strong under-estimation).

**Decision:** not used. The estimates would make multi-storey campus buildings (e.g. the 12-storey residence towers) look 2–4 storeys high, which is less truthful than an explicit placeholder.

| Building | Reference | Ref. m | ML m |
|---|---|---|---|
| Metro Tower | OSM height | 83.5 | 7.7 |
| Wells Fargo Building | OSM height | 63.7 | 16.8 |
| College of Media and Communication | OSM levels x 3.6 m | 51.4 | 16.4 |
| Architecture Building | OSM height | 48.1 | 15.8 |
| Park Tower | OSM height | 46.5 | 8.2 |
| Lubbock County Tax Office | OSM height | 43.6 | 11.6 |
| Chitwood Weymouth Residence Hall | OSM height | 40.8 | 18.8 |
| Coleman Residence Hall | OSM height | 40.8 | 8.5 |
| Citizens Tower | OSM levels x 3.6 m | 40.6 | 8.3 |
| Lubbock National Bank | OSM height | 38.4 | 14.0 |
| George H. Mahon Federal Building | OSM height | 30.7 | 20.0 |
| Lubbock County Courthouse | OSM height | 29.0 | 23.5 |
| Biology Building | OSM levels x 3.6 m | 22.6 | 21.7 |
| DoubleTree by Hilton Lubbock University Area | OSM levels x 3.6 m | 22.6 | 9.5 |
| Windsong at Carillon | OSM levels x 3.6 m | 19.0 | 16.1 |
| Honors Residence Hall | OSM levels x 3.6 m | 15.4 | 4.7 |
| (unnamed) | OSM levels x 3.6 m | 15.4 | 13.1 |
| (unnamed) | OSM levels x 3.6 m | 15.4 | 11.0 |
| (unnamed) | OSM levels x 3.6 m | 15.4 | 9.0 |
| (unnamed) | OSM levels x 3.6 m | 15.4 | 13.1 |
| (unnamed) | OSM levels x 3.6 m | 15.4 | 9.6 |
| (unnamed) | OSM levels x 3.6 m | 15.4 | 7.4 |
| (unnamed) | OSM levels x 3.6 m | 15.4 | 9.9 |
| (unnamed) | OSM levels x 3.6 m | 15.4 | 12.2 |
| Centre at Overton Park | OSM levels x 3.6 m | 15.4 | 12.1 |
