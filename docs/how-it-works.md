# How it works

Roundabout Lab is a microsimulation: every vehicle is an agent that follows, brakes, changes lanes and waits for gaps on its own. The point is a fair comparison. Each design gets the same cars, the same drivers and the same clock, so whatever changes on screen comes from the design.

This page walks through the Kirkland model, place #1. Most of it is the engine and carries over to any junction.

## The road

Kirkland's model covers NE 85th St from the two-lane roundabout at 114th Ave NE and Kirkland Way, along a 140 m link, through the I-405 interchange, and on to the 120th Ave NE signal. The interchange depends on the design:

| Design | 114th Ave junction | Under I-405 |
|---|---|---|
| Lights + cloverleaf (2022) | Signal | Cloverleaf: four 270° loops, merges and diverges, no ramp signals |
| Interim roundabouts (2026) | Two-lane roundabout | Two-lane "peanut" roundabout with slip lanes for right turns |
| Finished roundabouts (2027) | Two-lane roundabout (final striping) | The same peanut |
| Lights instead (what if) | Signal | A single-point signal (the 2019 signalised concept) |

In 2026 and 2027 NE 85th sits in a 7 m trench under the interchange; the grades climbing out slow trucks more than cars. The peanut is drawn a little exaggerated on purpose, so it reads like the local nickname.

## The drivers

- **Following:** the Intelligent Driver Model, with a shorter time gap at crawling speed (queues pack the way real queues do).
- **Curves:** speed from lateral acceleration, so rings and loops slow cars down.
- **Yield lines:** gap acceptance with a critical gap and a follow-up time, plus impatience. A driver who waits long enough accepts a smaller gap. Entering the inner lane of a two-lane roundabout means physically clearing the outer lane first.
- **Lane changes:** drivers who must change lanes wait at the start of the change for a real gap, still in their own lane, so they block the lane behind them, as they do in real life. Optional changes (the shorter line, the emptier lane) never stop and block anyone.
- **Merges** zipper into slow queues; after about 3 s of waiting someone lets you in.
- **Physical occupancy:** cars cannot drive through each other where lanes cross, merge or overlap, and a gridlock guard lets one car squeeze through when a closed loop of stopped cars forms.
- **Bad drivers** (10% by default): *hesitant* ones need much bigger gaps, *aggressive* ones force in and run fresh reds, *distracted* ones start late. Who is a bad driver is a deterministic function of the arrival, so the same driver is bad in every design.

## The demand

- **Counts:** City of Kirkland 15-minute turning-movement counts at 114th Ave NE and at 120th Ave NE, Thursday 3 November 2022.
- **Ramps:** WSDOT's 2022 Ramp & Roadway Report gives the peak-hour volume of every I-405 ramp at exit 18. In 2022 each cloverleaf ramp carried exactly one turn, so these are the ramp turning counts.
- **Fit:** the two sources disagree by a few percent (one Thursday against an annual weekday average), so the ramp turns and through movements are fitted to all of them by weighted least squares. Every input is matched within about 5%. The result is an origin-destination table per 15 minutes, for the morning and the evening rush.

## The assumed boundaries

Two things outside the modelled road shape the evening rush, and both are assumptions:

- **I-405 northbound is jammed** from 4:15 to 6:15 PM, so its on-ramp lets cars in at 900 an hour, a little under demand. Its queue can back into the peanut. The page's *I-405 flowing* switch removes this boundary.
- **The 120th Ave NE signal** runs a fixed 120 s cycle with 70 s of green for eastbound traffic. The corridor sits near a tipping point: a few seconds less green and the 120th queue backs into the interchange.

`npm run cause` switches each boundary off, one at a time and both together, and prints how much of each queue it explains.

## Signals

Each signal is a fixed-time Webster controller: cycle and splits from the counted flows, with right-turn overlaps. Turn-only lanes are timed with a lower saturation flow than through lanes, because protected lefts discharge more slowly. Right turn on red is not modelled.

## Fair comparisons

- **Same arrivals.** A seeded generator draws every arrival (time, origin, destination, driver type) once; every design replays exactly that list.
- **Averages over three seeds.** One random draw can move a design's evening average by about a fifth, so published numbers average three seeds. The screen shows the single seed closest to that average.
- **One world, many designs.** All four designs run in lockstep in the background, so switching is instant. Sliders (traffic, bad drivers) apply from the current minute on, and every design replays the change at the same sim time.
- **Snapshots** (`npm run snapshots`) store each design's state at the opening moments. Warm-up workers fast-forward anything else off the main thread, and a restored snapshot continues bit for bit.
- **Share links** carry the design, the clock, the slider timeline, staged crashes and the camera, so a link replays the same cars vehicle for vehicle.

## Safety: close calls, not crashes

Crashes never happen at random. Only *Stage a crash* stops one or two cars for three minutes. Safety is measured with surrogates:

- **Rear-end:** time to collision under 1.5 s while the follower needs more than 4.5 m/s² of braking (braking for a car that just merged in doesn't count).
- **Merge:** a roundabout entry accepted with less than 0.5 s to the next circulating car.
- **Crossing:** two signal movements that never share green arriving at the same point within 1.2 s, which only happens when someone runs a red.

A serious-crash index weights each close call by angle and by impact speed to the fourth power.

## Calibration

`npm run calibrate` drives a saturated roundabout entry against controlled circulating flows and compares its capacity with the HCM 6th edition entry-capacity curves. Two-lane entries land within about ±10% (right lane −3% to +10%, left lane −9% to +7%). Single-lane entries are within ±11% up to 700 vehicles an hour circulating and read low above that.

## Not modelled

- The I-405 mainline itself. Its congestion enters only through the on-ramp boundary.
- Pedestrians, bikes and buses.
- Traffic growth since 2022: use the traffic slider.
- The exact lane restrictions of the 2026 interim stage, which are not public in detail.
