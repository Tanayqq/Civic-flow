# 46 — Who-to-file-with verification record

Reviewer: **Kabir** · Date: **2026-11-26**

## Result

| Issue | Routed to | Rules |
|---|---|---|
| Potholes / road damage on a vehicle road or a **footpath beside a public road** | The ward's city corporation (Roads and footpaths) | `rule-pothole-{central,north,south,east,west}` |
| Garbage | The ward's city corporation (Solid waste management) | `rule-swm-{…}` |
| Streetlights | The ward's city corporation (Street lighting) | `rule-streetlight-{…}` |
| Water **pipe leaks** (citizen answers "pipe leak") | BWSSB (Water supply), helpline **1916** | `rule-water-pipe-bwssb-{…}` (2026-11-27) |
| Roadside **rainwater drain** overflow, or broken/missing slab over one | The ward's city corporation (Storm water drains), helpline **1533** | `rule-water-drain-{…}`, `rule-manhole-drain-{…}` (2026-11-27) |
| Overflow from a **manhole or closed chamber** | BWSSB (Sewerage), helpline **1916** | `rule-sewer-overflow-bwssb-{…}` (2026-11-27) |
| Missing manhole cover, "unsure" | **Manual check** — a cover may belong to sewers or other utilities | none |

Each corporation's channel is helpline **1533** (`tel:1533`).

## Evidence

**Ownership** — Greater Bengaluru Governance Act, 2024 (Karnataka Act 36 of 2025), text via PRS:
https://prsindia.org/files/bills_acts/acts_states/karnataka/2025/Act36of2025KA.pdf (India Code refused automated access).

- s.111: "it shall be the duty of the City Corporation to render necessary services … in respect of the matters enumerated as core functions in the First Schedule."
- First Schedule (1)(iv) "Roads including flyover, underpass, subway, traffic islands, footpath …"; s.15(1) "all roads, drains and other infrastructure … belong to the City Corporations"; s.197(1)(a) public streets vest in the City Corporation.
- First Schedule (1)(vi) "… solid and liquid waste management".
- First Schedule (1)(xvii) "… public amenities including street lighting"; s.220(1) "The City Corporation shall cause the public streets to be lighted".

**Authority identity and helpline** — each corporation's official site (`https://bengaluru{name}.karnataka.gov.in/home`) shows "Helpline: 1533" (checked 2026-11-26). BWSSB (call centre 1916) and BESCOM (24x7 helpline 1912) identities are verified from their official sites but not used for routing.

**BWSSB (2026-11-27)** — Bangalore Water Supply and Sewerage Act, 1964 (Karnataka Act 36 of 1964), text via FAOLEX (https://faolex.fao.org/docs/pdf/ind201320.pdf; amended to 1984; India Code refused automated access):

- s.15(1) "The Board shall be charged with the general duty of providing a supply … of water in the Bangalore Metropolitan Area and of making adequate provision for the sewerage and the disposal of the sewage".
- s.26 "all … pipes, taps, conduits and other works connected with the supply of water … shall vest in the Board and be subject to its control".
- s.2(1) the area is "the area of the Bangalore District urban".
- s.63(1) "all public sewers, all sewers in, alongside or under any public street … shall vest in the Board"; s.64(2) the Board maintains Board sewers; s.72 sewage and rain-water drains are distinct.
- The GBGA Act repeals only the BBMP Act 2020 (s.361), so the BWSSB Act remains in force.

Rules may now carry `condition: "answer:<questionId>=<value>"`; such a rule applies only when the citizen gave that answer.

## Not established

- **Helpline scope**: no official page states which complaint types 1533 accepts (`intake_scope_status: NOT_ESTABLISHED`). The app offers 1533 as the responsible corporation's official helpline, not as a confirmed intake for a specific category.
- **Sewage overflows**: BWSSB Act s.63 and GBGA Act s.197(1)(b) both vest sewers — conflicting.
- **Sewers (resolved 2026-11-27)**: a newer text of the BWSSB Act, as amended to Act 5 of 2011 (https://prsindia.org/files/bills_acts/acts_states/karnataka/1964/1964KR36.pdf), keeps s.63(1) vesting street sewers in the Board, s.64(2) "The Board shall maintain and keep in repair all Board sewers", and defines the area as the former BBMP jurisdiction (s.2(1a), 2010). The GBGA Act's s.197(1)(b) overlap has no overriding clause and the BWSSB Act is not repealed, so sewer overflows route to BWSSB; the overlap is noted on each rule. The review question separates roadside rainwater drains (corporation: GBGA First Schedule (1)(vi), s.15(1)) from manholes/closed chambers (BWSSB); missing manhole covers stay a manual check.
- **Water pipes**: the GBGA Act lists "water supply" as a corporation function but does not vest water works in it; BWSSB Act s.26 does vest them in the Board. Coverage assumes the corporation areas lie within Bengaluru Urban district.
- **Department names**: corporation sites do not publish department names, so departments are named by statutory function, e.g. "Street lighting (statutory function)".
- National highways and other roads not vested in the corporation are outside these rules.

## Intentionally still a manual check

- Any "Not sure" answer, and anything inside another compound or facility (private or other premises).
- Railway or other platform floors (railway intake is handled separately).
- Missing or broken manhole cover: the cover may belong to sewers (BWSSB), electricity or telecom lines.
- Dug-up or broken flooring around an opening: the road belongs to the corporation, but the Act does not say who must restore an opening dug by another agency.

## Corrections

- The pothole answer "Footpath or platform floor" mixed a road footpath (corporation, First Schedule (1)(iv) "footpath") with platforms; it is now split into "Footpath beside a public road" (routed) and "Railway or other platform floor" (manual check) (2026-11-27).
- `rule-streetlight-bescom` routed streetlights to BESCOM. The Act assigns street lighting to the city corporation; that rule is now `ownership_status: CONFLICTING` and inactive.
- BWSSB and BESCOM official names use "Bengaluru", not "Bangalore".

## Loading

`npm run seed:verified` loads VERIFIED authorities and departments, and channels/rules that pass production evidence checks (active, reviewed identity/scope/ownership), alongside the verified wards. It never touches categories or records it does not load.
