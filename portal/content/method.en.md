---
title: Method and data
description: How Roundabout Lab simulates: car-following, gap acceptance at roundabout entries, signal timing, and which inputs are measured and which are assumed.
---
## In one line

Every vehicle is simulated on its own: it follows, brakes and waits for a gap at the roundabout entry the way real drivers do. The designs for one junction all run with **the same cars and the same drivers**, so differences come from the design alone.

## How cars drive

- **Following**: the Intelligent Driver Model (IDM), with tighter gaps at low speed; curve speeds limited by lateral acceleration.
- **Entering a roundabout**: Highway Capacity Manual (HCM) critical and follow-up headways, with impatience for drivers who have waited long. Two-lane entry capacity is within ±10% of HCM 6th edition.
- **Lane changes and merges**: yield first, then zipper into slow queues; someone usually lets you in after about 3 s.
- **Signals**: one fixed-time Webster controller per junction, sized for the peak hour.
- **Bad drivers**: hesitant (wait for huge gaps), aggressive (force in, run yellows), distracted (react late). 10% by default. A driver's type follows from their arrival, so every design sees the same people.

## Data

- **Measured**: each place's own traffic counts (turning counts, ramp volumes), listed with their dates and sources on its page.
- **Assumed**: anything not in the public record, such as planned lane assignments, some signal timings and congestion beyond the modelled area. Each place's page says which, with its numbers and method.
- **Roundabout catalog**: every roundabout in Washington from OpenStreetMap (ODbL); cities and ZIP codes from the US Census Bureau.

## Limits

- A page's numbers are the average of three runs with different random arrivals on one typical weekday; real days differ.
- Pedestrians, bikes and bus stops are not simulated.
- This is an illustrative simulation, not an engineering study, and not affiliated with any transportation agency or city.

## Safety measure

"Close calls" are surrogate measures: two cars at current speeds would collide within 1.5 s and the follower needs hard braking; a roundabout entry accepted with less than 0.5 s to the next car; or a red-light runner and cross traffic passing the same point within 1.2 s. Severity is weighted by angle and speed. Real crashes never happen at random; only "Stage a crash" creates one.
