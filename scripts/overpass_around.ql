[out:json][timeout:300][bbox:33.46,-102.03,33.66,-101.76];
(
  nwr["shop"~"^(supermarket|wholesale|convenience|department_store|mall|variety_store|electronics|computer|mobile_phone|hardware|doityourself|books|furniture|second_hand|bicycle|sports|stationery|laundry|dry_cleaning|optician)$"]["name"];
  nwr["amenity"~"^(restaurant|fast_food|cafe|ice_cream|food_court|pharmacy|post_office|bank|hospital|clinic|cinema|laundry|townhall|library)$"]["name"];
  nwr["office"="government"]["name"];
  nwr["leisure"~"^(park|fitness_centre|bowling_alley|water_park)$"]["name"];
  nwr["tourism"~"^(museum|zoo|theme_park)$"]["name"];
);
out center tags qt;
