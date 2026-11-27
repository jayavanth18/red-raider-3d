# Official TTU building numbers -> OSM footprints

Source: `Resources/T_LBB01.pdf` (TTU Main Campus map, Operations Division, revision 29 Jan 2018).

Georeference: affine fit, 83/21 control points kept, median residual 15.5 m, max 45.3 m.

Number labels found: 162 — high 72, medium 40, low 20, unmatched 30.

High = label inside the footprint **and** the printed name shares a word with the OSM name.
Medium = label inside the footprint (name not comparable), or name agrees and label within 8 m.
Low/unmatched are **not used** — they are listed for manual review.

Seed control points (hand-picked landmarks): 0010 Student Union, 0205 Texas Tech University Library, 0390 United Supermarkets Arena, 0012 Holden Hall, 0002 Administration Building, 0274 Texas Tech School of Law, 0005 Chemistry Building, 0245 Museum of Texas Tech University, 0343 Student Recreation Center, 0026 McKenzie-Merket Alumni Center, 0408 Sports Performance Center, 0001 Human Sciences Building, 0028 Drane Hall, 0265 Coleman Residence Hall, 0379 Bayer Plant Science Building, 0004 Electrical and Computer Engineering, 0385 International Cultural Center, 0420 Student Wellness Center, 0230 Psychology Building, 0477 West Village Residence Hall A, 0272 Architecture Building. The fit is then refined on every label whose printed name agrees with the OSM name.

| No. | Map label words | OSM id | OSM name | Method | Confidence |
|---|---|---|---|---|---|
| 0001 | SCIENCES HUMAN | w77692094 | Human Sciences Building | label inside footprint | high |
| 0002 | ADMINISTRATION | w75509107 | Administration Building | label inside footprint | high |
| 0003 | SOUTH ENGINEERING MECHANICAL | w1088962637 | Mechanical Engineering South | label inside footprint | high |
| 0005 | CHEMISTRY | w75509110 | Chemistry Building | label inside footprint | high |
| 0007 | SCIENCE AGRICULTURAL | w77698785 | Agricultural Sciences Building | label inside footprint | high |
| 0009 | ENGINEERING CIVIL LAB | w77688006 | Civil Engineering | label inside footprint | high |
| 0010 | BUILDING UNION STUDENT | w75509106 | Student Union | label inside footprint | high |
| 0011 | MUSIC BUILDING | w77692095 | Music Building | label inside footprint | high |
| 0012 | HALL HOLDEN | r4771132 | Holden Hall | label inside footprint | high |
| 0016 | ENGINEERING AND MANUFACTURING SYSTEMS INDUSTRIAL, TEMP. | w78290525 | Industrial, Mechanical & Systems Engineering | label inside footprint | high |
| 0025 | HALL MCCLELLAN OFFICE | w77693444 | McClellan Hall | label inside footprint | high |
| 0026 | CENTER ALUMNI MERKET | w177619518 | McKenzie-Merket Alumni Center | label inside footprint | high |
| 0027 | HALL DOAK COTTAGE | w77692091 | Doak Hall | label inside footprint | high |
| 0028 | HALL DRANE | w77693456 | Drane Hall | label inside footprint | high |
| 0029 | HALL HORN HALL KNAPP | w77693451 | Horn/Knapp Residence Hall | label inside footprint | high |
| 0030 | HALL KNAPP HALL HORN | w77693451 | Horn/Knapp Residence Hall | label inside footprint | high |
| 0034 | HALL SNEED | w77606347 | Sneed Residence Hall | label inside footprint | high |
| 0036 | HALL GORDON | w77688027 | Gordon/Bledsoe Residence Hall | label inside footprint | high |
| 0189 | ENGINEERING PETROLEUM TERRY FULLER | w270670719 | Petroleum Engineering | label inside footprint | high |
| 0190 | MOVEMENT CREATIVE | w405803331 | Creative Motion Dance Studio | label inside footprint | high |
| 0191 | HALL WEEKS | w77612529 | Weeks Hall | label inside footprint | high |
| 0205 | LIBRARY LIBRARY COLL./SPECIAL | w75508850 | Texas Tech University Library | label inside footprint | high |
| 0206 | CENTER ENGINEERING SOUTH CENTER ENGINEERING | w1088962635 | Engineering Center | label inside footprint | high |
| 0210 | LAB TECHNOLOGY AND ENGINEERING | w77688008 | Engineering & Technology Lab | label inside footprint | high |
| 0211 | WILDLIFE & FISHERIES ANNEX CASNR | w77698787 | Fisheries & Wildlife Research | label inside footprint | high |
| 0212 | PLANT PHYSICAL | w77712935 | Physical Plant | label inside footprint | high |
| 0226 | HALL WALL | r9403464 | Wall/Gates Residence Hall | label inside footprint | high |
| 0227 | HALL GATES | r9403464 | Wall/Gates Residence Hall | label inside footprint | high |
| 0231 | THEATRE MAEDGEN, CHARLES JR. E. | w77697909 | University Theatre | label inside footprint | high |
| 0234 | HALL HULEN | r9403465 | Hulen/Clement Residence Hall | label inside footprint | high |
| 0235 | HALL CLEMENT | r9403465 | Hulen/Clement Residence Hall | label inside footprint | high |
| 0237 | ANNEX 3D ART | w77712986 | Art 3D Annex | label inside footprint | high |
| 0245 | MUSEUM | w406115842 | Museum of Texas Tech University | label inside footprint | high |
| 0246 | COMMUNICATION MEDIA & | w77698773 | College of Media and Communication | label inside footprint | high |
| 0265 | HALL COLEMAN | w337421261 | Coleman Residence Hall | label inside footprint | high |
| 0266 | HALL WEYMOUTH | w177619519 | Chitwood Weymouth Residence Hall | label inside footprint | high |
| 0267 | FACILITY DINING COMPLEX | w77712944 | Wiggins Complex/Dining Hall | label inside footprint | high |
| 0271 | BIOLOGY | w77612525 | Biology Building | label inside footprint | high |
| 0272 | ARCHITECTURE | w77698778 | Architecture Building | label inside footprint | high |
| 0273 | PLANT COOLING HEATING CENTRAL & | w77712974 | Central Heating & Cooling I | label inside footprint | high |
| 0274 | LAW | w78290251 | Texas Tech School of Law | label inside footprint | high |
| 0319 | GREENHOUSE UNIVERSITY | w178113807 | Plant Sciences Greenhouse | label inside footprint | high |
| 0321 | MANAGEMENT WILDLIFE SW GODDARD RANGE | r3618990 | Goddard Range and Wildlife Management Building | label inside footprint | high |
| 0322 | CENTER RESEARCH ENGINEERING | w75509109 | Engineering and Materials Research Center | label inside footprint | high |
| 0325 | TECHNOLOGY FOOD AG. SCIENCE AGRICULTURAL | w1116086967 | Food Technology | label inside footprint | high |
| 0342 | MEAT ARENA LAB LIVESTOCK & | w78064480 | Livestock Arena / Meat Lab | label inside footprint | high |
| 0343 | CENTER RECREATION STUDENT EWALT | w78290252 | Student Recreation Center | label inside footprint | high |
| 0372 | SERVICES HOUSING | w77712994 | Housing Services | label inside footprint | high |
| 0374 | NORTH ENGINEERING MECHANICAL | w1088962638 | Mechnical Engineering North | label inside footprint | high |
| 0377 | BUILDING SYSTEM OFFICE | w464136806 | TTU System Administration Building | label inside footprint | high |
| 0385 | CENTER CULTURAL INTERNATIONAL | w77809690 | International Cultural Center | label inside footprint | high |
| 0387 | COLL. LIBRARY COLL./SPECIAL SW PAVILLION | w77697918 | Southwest Collection/Special Collection Library | label inside footprint | high |
| 0389 | CENTER SUPPORT ADMINISTRATIVE | w77807810 | University Parking Services / Administrative Support Center | label inside footprint | high |
| 0390 | ARENA SUPERMARKETS UNITED | w78290254 | United Supermarkets Arena | label inside footprint | high |
| 0397 | SCIENCES FOOD & LAB ANIMAL & | w177621743 | Animal and Food Sciences | label inside footprint | high |
| 0398 | AUTISM FOR CENTER BURKHART | w340313066 | Burkhart Center for Autism Education & Research | label inside footprint | high |
| 0401 | SCIENCE EXPERIMENTAL | w337402492 | Experimental Sciences Building | label inside footprint | high |
| 0403 | PAVILION GARST | w78068010 | Garst Pavilion | label inside footprint | high |
| 0406 | GARAGE PARKING FLINT | w177618618 | Flint Ave Garage | label inside footprint | high |
| 0408 | CENTRE PERFORMANCE SPORTS | w567946419 | Sports Performance Center | label inside footprint | high |
| 0418 | FACILITY TRAINING FOOTBALL | w177621747 | Athletic Training Complex | label inside footprint | high |
| 0419 | MARSHA CENTER SHARP | w177618620 | Marsha Sharp Center for Student Athletics | label inside footprint | high |
| 0420 | CENTER WELLNESS STUDENT | w177618619 | Student Wellness Center | label inside footprint | high |
| 0437 | HALL MURRAY | w177618257 | Murray Residence Hall | label inside footprint | high |
| 0441 | FACILITY SOFTBALL WOMEN'S | w177627451 | Women's Softball Facility | label inside footprint | high |
| 0454 | HALL COLLEGE HONORS | w531384578 | Honors Residence Hall | label inside footprint | high |
| 0478 | FACILITY COMMONS DINING THE | w340313065 | The Commons Food Court | label inside footprint | high |
| 0482 | RESEARCH INNOVATION PARK | w472210740 | TTU Innovation Hub | label inside footprint | high |
| 1001 | LIBRARY SMITH PRESTON | w78079416 | Preston Smith Library | label inside footprint | high |
| 1003 | PLAZA MEDICAL PHYSICIAN'S TEXAS TECH | w1012597996 | Texas Tech Physicians Medical Pavilion | label inside footprint | high |
| 1501 | PLAZA OFFICE MEDICAL | w1012597993 | Medical Office Plaza I | label inside footprint | high |
| NI1000 | EDUCATION CARE CENTER GERIATRIC GARRISON & | w78057635 | Garrison Geriatric Education and Care Center | label inside footprint | high |
| 0006 | SCIENCES MATHEMATICAL | w77612510 | Mathematics & Statistics | label inside footprint | medium |
| 0008 | SCIENCE | w77612519 | Science Building | nearest footprint (1 m) | medium |
| 0024 | PAVILLION AG. TECHNOLOGY FOOD ED. | w77697917 | Agricultural Pavillion | nearest footprint (1 m) | medium |
| 0033 | HALL WEST | w77606346 | West Hall | nearest footprint (5 m) | medium |
| 0035 | HALL BLEDSOE | w77688027 | Gordon/Bledsoe Residence Hall | nearest footprint (8 m) | medium |
| 0040 | OFFICES DIRECTOR ATHLETIC | r9104954 |  | label inside footprint | medium |
| 0041 | OFFICE TICKET | r9104954 |  | label inside footprint | medium |
| 0081 | ANNEX CASNR | w77698788 | Landscape Architecture and Range Wildlife and Fisheries Management | label inside footprint | medium |
| 0133 | ED. & COMM. AG. | w77698786 | Agricultural Education | label inside footprint | medium |
| 0209 | SCIENCE (SOUTH) BAYER PLANT (WEST) MANAGEMENT PLANT WILDLIFE | w270670718 | Bayer Plant Science Building | nearest footprint (4 m) | medium |
| 0223 | MANAGEMENT SPORT & KINESIOLOGY | w383931842 |  | label inside footprint | medium |
| 0230 | SCIENCES PSYCHOLOGICAL | w77692097 | Psychology Building | label inside footprint | medium |
| 0232 | HALL STANGEL | w77606345 | Stangel Murdough Residence Hall | nearest footprint (2 m) | medium |
| 0233 | HALL MURDOUGH | w77606345 | Stangel Murdough Residence Hall | nearest footprint (7 m) | medium |
| 0242 | AND LIT MOD. CLASS. LANG & BARN DAIRY | r4771131 | Foreign Language Building | label inside footprint | medium |
| 0264 | HALL CHITWOOD | w177619519 | Chitwood Weymouth Residence Hall | nearest footprint (2 m) | medium |
| 0323 | FACILITIES AQUATIC RECREATIONAL | w78290253 | Student Pool | label inside footprint | medium |
| 0326 | BUILDING DEVITT MALLET RANCH & | w78068009 | National Ranching Heritage Center | label inside footprint | medium |
| 0335 | ART | w77698775 | Art Building | nearest footprint (4 m) | medium |
| 0368 |  | w78290533 | Pulse Lab | label inside footprint | medium |
| 0379 | GREENHOUSE SCIENCE BAYER CROP | w464250212 |  | label inside footprint | medium |
| 0388 | SERVICE ATHLETIC MECH. BASEBALL | w78055455 |  | label inside footprint | medium |
| 0391 | HALLS RESIDENCE CARPENTER/WELLS | r10012648 | Carpenter/Wells Residential Complex | nearest footprint (7 m) | medium |
| 0392 | EDUCATION | w77612539 | Education Building | nearest footprint (8 m) | medium |
| 0394 | T.T.U.P.D. | w406116836 | Texas Tech Police Department | label inside footprint | medium |
| 0439 | ENGINEERING CHEMICAL ENGINEERING CHEMICAL | w531605594 | Chemical Engineering | nearest footprint (3 m) | medium |
| 0440 | LANIER | w78290251 | Texas Tech School of Law | label inside footprint | medium |
| 0442 | (MAIN) INNOVATION SEEDS CROPSCIENCE | w464250209 | University College | label inside footprint | medium |
| 0443 | ADDICTIONS STUDY & OF CENTER FOR CDRC | w77692092 | Child Development Research Center | label inside footprint | medium |
| 0444 | COMPLEX SOCCER JOHN | w177627452 |  | label inside footprint | medium |
| 0445 | EXPANSION SIDE EAST | r9104954 |  | label inside footprint | medium |
| 0452 | FACILITY INDOOR GERALD | w177850971 |  | label inside footprint | medium |
| 0470 | CENTER LIVERMORE FIELD | w531605595 | Livermore Center | nearest footprint (2 m) | medium |
| 0479 | HALL TALKINGTON & MARGARET JT | w335654157 | J.T. and Margaret Talkington Residence Hall | nearest footprint (0 m) | medium |
| 0502 | SERVICES COMMUNICATION | w455584354 |  | label inside footprint | medium |
| 1000 | CENTER SCIENCES HEALTH | w78960324 |  | label inside footprint | medium |
| 1002 | CENTER CONFERENCE McINTURFF | w1012597995 | Health Sciences Center Academic Classroom Building | label inside footprint | medium |
| 1005 | CENTER PAIN INTL. TECH | w337426994 |  | label inside footprint | medium |
| 1700 | MEDICAL UNIVERSITY | w78960324 |  | label inside footprint | medium |
| NC0040 | SIDE WEST | r9104954 |  | label inside footprint | medium |
| 0004 | ENGINEERING ELECTRICAL ENGINEERING | w78290533 | Pulse Lab | nearest footprint (9 m) | low |
| 0018 | OFFICE DEVELOPMENT E.S. | w77693443 | Development Building | nearest footprint (9 m) | low |
| 0031 | COTTAGE SCIENCE HUMAN | w77612529 | Weeks Hall | nearest footprint (32 m) | low |
| 0083 | (SOUTH) PLANT MANAGEMENT SW WILDLIFE | w270670718 | Bayer Plant Science Building | nearest footprint (12 m) | low |
| 0305 | ANNEX PLANT PHYSICAL | w77712927 |  | nearest footprint (4 m) | low |
| 0310 | ROOM DRESSING TRACK | w78055459 |  | nearest footprint (0 m) | low |
| 0344 |  | w78290252 | Student Recreation Center | nearest footprint (4 m) | low |
| 0345 | TEMP. ENGINEERING CHEMICAL ENGINEERING CHEMICAL | w78290525 | Industrial, Mechanical & Systems Engineering | nearest footprint (24 m) | low |
| 0346 |  | w78290252 | Student Recreation Center | nearest footprint (48 m) | low |
| 0349 |  | w78290252 | Student Recreation Center | nearest footprint (12 m) | low |
| 0356 | TX/FM KTTZ 3 - BLDG. | w78064479 |  | nearest footprint (11 m) | low |
| 0393 | ENGLISH/PHILOSOPHY MOD. SCIENCE | w77612541 | English/Philosophy Building | nearest footprint (13 m) | low |
| 0405 | PLAZA TTU | w405039151 | Texas Tech Plaza Office Building | nearest footprint (15 m) | low |
| 0407 | PRESSBOX PEVEHOUSE BEVERLY | w769001063 |  | nearest footprint (1 m) | low |
| 0436 | FACILITY SOFTBALL REC. | w769002943 |  | nearest footprint (8 m) | low |
| 0438 | BUSINESS OF COLLEGE HONORS RAWLS | w177618256 | Rawls College of Business | nearest footprint (17 m) | low |
| 0476 | NRHC (MAIN) INNOVATION | w464250211 |  | nearest footprint (7 m) | low |
| 0477 |  | w464136799 | West Village Residence Hall A | nearest footprint (14 m) | low |
| 1120 | MAIN TECH STREET | w459470594 | Saint Elizabeth Catholic Church | nearest footprint (3 m) | low |
| NI1001 | LAB CONSERVATION WATER STRESS AND | w78290521 | USDA Agriculture Research Service | nearest footprint (6 m) | low |
| 0013 | INSTITUTE WIND NATIONAL MAINTENANCE/CANTON GROUNDS |  |  |  | unmatched |
| 0125 | STATION T.V. EDUCATIONAL |  |  |  | unmatched |
| 0156 | STORAGE THROWS TRACK |  |  |  | unmatched |
| 0207 | ENGINEERING CHEMICAL FIELD |  |  |  | unmatched |
| 0236 | FACILITIES ANTENNA |  |  |  | unmatched |
| 0297 | E.S. |  |  |  | unmatched |
| 0298 | E.S. |  |  |  | unmatched |
| 0299 | E.S. ADDICTIONS STUDY OF FOR |  |  |  | unmatched |
| 0300 | E.S. |  |  |  | unmatched |
| 0301 | E.S. CLUBHOUSE BASEBALL |  |  |  | unmatched |
| 0302 | E.S. CENTER |  |  |  | unmatched |
| 0324 | PLANT COOLING #2 HEATING CENTRAL & |  |  |  | unmatched |
| 0348 | E.S. |  |  |  | unmatched |
| 0351 | MECH. BASEBALL OFFICE |  |  |  | unmatched |
| 0381 | OFFICE TICKET |  |  |  | unmatched |
| 0383 | ROOM LOCKER |  |  |  | unmatched |
| 0384 | ROOM LOCKER DAN CONCESSIONS |  |  |  | unmatched |
| 0400 | SHOP PARKING UNIVERSITY |  |  |  | unmatched |
| 0409 | OFFICE |  |  |  | unmatched |
| 0411 | WILDLIFE |  |  |  | unmatched |
| 0414 | CLUBHOUSE BASEBALL |  |  |  | unmatched |
| 0453 |  |  |  |  | unmatched |
| 0456 | SUPPORT SOCCER 1-4 |  |  |  | unmatched |
| 0457 |  |  |  |  | unmatched |
| 1004 | BUILDING INCINERATOR |  |  |  | unmatched |
| 410 | CONCESSIONS ROOM LOCKER |  |  |  | unmatched |
| 485 | HOUSE 2 RAWLS PUMP |  |  |  | unmatched |
| NC0436 | SHED MAINT. SOFTBALL REC. |  |  |  | unmatched |
| NC0505 | EAST HOUSE PUMP |  |  |  | unmatched |
| NI0001 | CHAPEL HANCE |  |  |  | unmatched |
