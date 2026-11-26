# 46 — Who-to-file-with verification record

Reviewer: **Kabir** · Date: **2026-11-26**

## Result

| Issue | Routed to | Rules |
|---|---|---|
| Potholes / road damage | The ward's city corporation (Roads and footpaths) | `rule-pothole-{central,north,south,east,west}` |
| Garbage | The ward's city corporation (Solid waste management) | `rule-swm-{…}` |
| Streetlights | The ward's city corporation (Street lighting) | `rule-streetlight-{…}` |
| Water leaks / sewage, open manholes | **Manual check** — ownership not proven | BWSSB rules stay inactive |

Each corporation's channel is helpline **1533** (`tel:1533`).

## Evidence

**Ownership** — Greater Bengaluru Governance Act, 2024 (Karnataka Act 36 of 2025), text via PRS:
https://prsindia.org/files/bills_acts/acts_states/karnataka/2025/Act36of2025KA.pdf (India Code refused automated access).

- s.111: "it shall be the duty of the City Corporation to render necessary services … in respect of the matters enumerated as core functions in the First Schedule."
- First Schedule (1)(iv) "Roads including flyover, underpass, subway, traffic islands, footpath …"; s.15(1) "all roads, drains and other infrastructure … belong to the City Corporations"; s.197(1)(a) public streets vest in the City Corporation.
- First Schedule (1)(vi) "… solid and liquid waste management".
- First Schedule (1)(xvii) "… public amenities including street lighting"; s.220(1) "The City Corporation shall cause the public streets to be lighted".

**Authority identity and helpline** — each corporation's official site (`https://bengaluru{name}.karnataka.gov.in/home`) shows "Helpline: 1533" (checked 2026-11-26). BWSSB (call centre 1916) and BESCOM (24x7 helpline 1912) identities are verified from their official sites but not used for routing.

## Not established

- **Helpline scope**: no official page states which complaint types 1533 accepts (`intake_scope_status: NOT_ESTABLISHED`). The app offers 1533 as the responsible corporation's official helpline, not as a confirmed intake for a specific category.
- **Water / sewage / manholes**: the Act lists "water supply" as a corporation function and s.197(1)(b) vests "all sewers, drains" in the corporation, while BWSSB operates under its own Act (1964). Conflicting; needs the BWSSB Act before any rule is activated.
- **Department names**: corporation sites do not publish department names, so departments are named by statutory function, e.g. "Street lighting (statutory function)".
- National highways and other roads not vested in the corporation are outside these rules.

## Corrections

- `rule-streetlight-bescom` routed streetlights to BESCOM. The Act assigns street lighting to the city corporation; that rule is now `ownership_status: CONFLICTING` and inactive.
- BWSSB and BESCOM official names use "Bengaluru", not "Bangalore".

## Loading

`npm run seed:verified` loads VERIFIED authorities and departments, and channels/rules that pass production evidence checks (active, reviewed identity/scope/ownership), alongside the verified wards. It never touches categories or records it does not load.
