# Field formats reference

Formats below match backend validation in [verifik-backend](https://github.com/Open-Verifik/verifik-backend). Dates use **DD/MM/YYYY** unless noted. Examples are synthetic placeholders with the same shape as a real value. They are not records of a real person.

Tool names are the MCP tool names exposed to agents (see [tool name mapping](#tool-name-mapping)).

## Tool name mapping

| Old tool name (0.1.0) | New tool name (0.1.2) |
|-----------------------|------------------------|
| `document-liveness` | `document_liveness` |
| `co_bogota_taxi_driver_card` | `colombia_bogota_taxi_driver_card` |
| `co_bogota_taxi_plate` | `colombia_bogota_taxi_plate` |
| `costarica_api_identity_lookup` | `costa_rica_api_identity_lookup` |
| `costarica_api_voting_location` | `costa_rica_api_voting_location` |

All other tool names are unchanged.

## Field format table

| Tool | Field | Format | Example |
|------|-------|--------|---------|
| `bolivia_api_identity_lookup` | `documentType` | enum: CI | CI |
| `bolivia_api_identity_lookup` | `documentNumber` | string | 1234567 |
| `bolivia_api_identity_lookup` | `dateOfBirth` | DD/MM/YYYY | 01/01/1990 |
| `bolivia_api_vehicle_soat` | `plate` | string | ABC1234 |
| `bolivia_api_voting_location` | `documentType` | enum: CI | CI |
| `bolivia_api_voting_location` | `documentNumber` | string | 0000001 |
| `bolivia_api_voting_location` | `dateOfBirth` | DD/MM/YYYY | 02/02/1990 |
| `brasil_api_criminal_history` | `documentType` | enum: CPF | CPF |
| `brasil_api_criminal_history` | `documentNumber` | string | 123.456.789-09 |
| `brasil_api_criminal_history` | `dateOfBirth` | DD/MM/YYYY | 03/03/1990 |
| `brasil_api_identity_lookup` | `documentType` | enum: CPF | CPF |
| `brasil_api_identity_lookup` | `documentNumber` | 11 digits (dots/dashes allowed) | 123.456.789-09 |
| `brasil_api_identity_lookup` | `dateOfBirth` | DD/MM/YYYY | 03/03/1990 |
| `chile_api_identity_lookup` | `documentType` | enum: RUN | RUN |
| `chile_api_identity_lookup` | `documentNumber` | string | 12345678 |
| `colombia_bogota_taxi_driver_card` | `card` | 5–15 chars | 1234567 |
| `colombia_bogota_taxi_plate` | `plate` | 6 chars | ABC123 |
| `colombia_api_driver` | `documentType` | enum: CC, CE, PA, PPT, NIT | CC |
| `colombia_api_driver` | `documentNumber` | string | 12345678 |
| `colombia_api_driver_basic` | `documentType` | enum: CC, CE, PA, PPT | — |
| `colombia_api_driver_basic` | `documentNumber` | string | — |
| `colombia_api_driver_basic` | `primerApellido` | string | — |
| `colombia_api_identity_lookup` | `documentType` | enum: CC, CE, PPT, NIT, PEP | CC |
| `colombia_api_identity_lookup` | `documentNumber` | 5–10 digits | 1234567890 |
| `colombia_api_identity_lookup_by_name` | `primerNombre` | string | TEST |
| `colombia_api_identity_lookup_by_name` | `primerApellido` | string | PERSONA |
| `colombia_api_identity_lookup_by_name` | `sexo` | enum: MASCULINO, FEMENINO, M, F | FEMENINO |
| `colombia_api_identity_lookup_by_name` | `fecha` | DD/MM/YYYY (birth date) | 04/04/1990 |
| `colombia_api_identity_lookup_by_name` | `segundoNombre` | string (optional) | USER |
| `colombia_api_identity_lookup_by_name` | `segundoApellido` | string (optional) | SAMPLE |
| `colombia_api_identity_lookup_extra` | `documentType` | enum: CC | CC |
| `colombia_api_identity_lookup_extra` | `documentNumber` | string | 1234567890 |
| `colombia_api_identity_lookup_extra` | `date` | DD/MM/YYYY (issue date) | 05/05/2000 |
| `colombia_api_identity_lookup_premium` | `documentNumber` | 5–10 digits | 1234567890 |
| `colombia_api_identity_lookup_procuraduria` | `documentType` | enum: CC, CE, PPT, NIT, PEP | CC |
| `colombia_api_identity_lookup_procuraduria` | `documentNumber` | string | 12345678 |
| `colombia_api_identity_lookup_registraduria` | `documentType` | enum: CC | — |
| `colombia_api_identity_lookup_registraduria` | `documentNumber` | string | — |
| `colombia_api_identity_lookup_vigencia` | `documentNumber` | 5–10 digits | — |
| `colombia_api_identity_pep_foreigner_id` | `expeditionDate` | DD/MM/YYYY | 06/06/2000 |
| `colombia_api_identity_pep_foreigner_id` | `documentNumber` | string | 123456789012345 |
| `colombia_api_identity_ppt_foreigner_id` | `expeditionDate` | DD/MM/YYYY (≥ 01/03/2021, before today) | 01/01/2024 |
| `colombia_api_identity_ppt_foreigner_id` | `documentNumber` | string | 1234567 |
| `colombia_api_judicial_processes` | `documentType` | enum: CC, NIT | CC |
| `colombia_api_judicial_processes` | `documentNumber` | string | 12345678 |
| `colombia_api_military_situation` | `documentType` | enum: CC | CC |
| `colombia_api_military_situation` | `documentNumber` | string | 1234567890 |
| `colombia_api_registraduria_matrimonio` | `documentNumber` | string (+ `sexo`) | 1234567890 |
| `colombia_api_registraduria_matrimonio` | `primerNombre` | string (+ `primerApellido`, `sexo`, `fecha`) | — |
| `colombia_api_registraduria_matrimonio` | `primerApellido` | string | — |
| `colombia_api_registraduria_matrimonio` | `fecha` | DD/MM/YYYY (marriage date) | — |
| `colombia_api_registraduria_matrimonio` | `serial` | string (serial-only mode) | — |
| `colombia_api_registraduria_matrimonio` | `sexo` | enum: MASCULINO, FEMENINO, M, F | — |
| `colombia_api_registraduria_serial` | `serial` | 4–10 chars | — |
| `colombia_api_rui` | `documentType` | enum: CC, CE, TI, PPT, PEP, RC | CC |
| `colombia_api_rui` | `documentNumber` | 5–15 chars | 1234567890 |
| `colombia_api_runt_owners` | `plate` | 5–9 chars | — |
| `colombia_api_runt_vehicle_by_plate_only` | `plate` | 5–9 chars | ABC123 |
| `colombia_api_vehicle` | `documentType` | enum: CC, TI, CE, PA, RC | CC |
| `colombia_api_vehicle` | `documentNumber` | string | 12345678 |
| `colombia_api_vehicle` | `plate` | string | ABC123 |
| `costa_rica_api_traffic_infractions` | `plate` | 3–12 chars | 123456 |
| `costa_rica_api_identity_lookup` | `documentType` | enum: CCCR | CCCR |
| `costa_rica_api_identity_lookup` | `documentNumber` | string | 123456789 |
| `costa_rica_api_voting_location` | `documentType` | enum: CCCR | CCCR |
| `costa_rica_api_voting_location` | `documentNumber` | 9–13 digits | 000000001 |
| `document_liveness` | `image` | base64 JPEG/PNG or HTTPS URL | — |
| `document_liveness` | `validateScreenReplay` | boolean | true |
| `document_liveness` | `validatePrintedCopy` | boolean | — |
| `document_liveness` | `validatePortraitSubstitution` | boolean | — |
| `document_liveness` | `validateDigitalManipulation` | boolean | — |
| `document_liveness` | `saveImage` | boolean (optional) | — |
| `ecuador_api_identity_lookup` | `documentNumber` | string | 1234567890 |
| `honduras_api_identity_lookup` | `documentType` | enum: DNIHN | DNIHN |
| `honduras_api_identity_lookup` | `documentNumber` | string | 0000000000001 |
| `honduras_api_voting_location` | `documentType` | enum: DNIHN | DNIHN |
| `honduras_api_voting_location` | `documentNumber` | 13 digits | 0000000000002 |
| `mexico_api_ine_validate` | `documentType` | enum: INE | INE |
| `mexico_api_ine_validate` | `documentNumber` | 9–18 chars (CIC, OCR, or clave de elector) | 1234567890123 |
| `mexico_api_ine_validate` | `citizenIdentifier` | string (models E–H with CIC) | — |
| `mexico_api_ine_validate` | `emissionNumber` | string (model C with OCR/clave) | — |
| `mexico_api_ine_validate` | `model` | enum: C, D, E, F, G, H | — |
| `mexico_identity_lookup` | `documentType` | enum: CURP | CURP |
| `mexico_identity_lookup` | `documentNumber` | 18-char CURP | AAAA900101HDFXXX00 |
| `paraguay_api_identity_lookup` | `documentNumber` | string | 1234567 |
| `peru_api_vehicle` | `plate` | string | ABC123 |
| `peru_api_vehicle_soat` | `plate` | string | ABC123 |
| `peru_identity_extra_lookup_v3` | `documentType` | enum: DNI | DNI |
| `peru_identity_extra_lookup_v3` | `documentNumber` | string | 12345678 |
| `peru_identity_lookup_v3` | `documentType` | enum: DNI | DNI |
| `peru_identity_lookup_v3` | `documentNumber` | string | 00000001 |
| `spain_api_identity_lookup` | `documentType` | enum: NIE, DNIES | DNIES |
| `spain_api_identity_lookup` | `expirationDate` | DD/MM/YYYY | 01/01/2030 |
| `spain_api_identity_lookup` | `documentNumber` | string | 12345678Z |
| `world_api_dea` | `fullName` | string (name search mode) | — |
| `world_api_dea` | `documentType` | enum (document search mode) | CC |
| `world_api_dea` | `documentNumber` | string | 12345678 |
| `world_api_dea` | `dateOfBirth` | DD/MM/YYYY (required for CCPA, CI, CPF, DUI, CCUY) | — |
| `world_api_dea` | `expirationDate` | DD/MM/YYYY (required for CE, PPT, PEP) | — |
| `world_api_europol` | `fullName` | string | — |
| `world_api_europol` | `documentType` | enum | CC |
| `world_api_europol` | `documentNumber` | string | 12345678 |
| `world_api_europol` | `dateOfBirth` | DD/MM/YYYY | — |
| `world_api_europol` | `expirationDate` | DD/MM/YYYY | — |
| `world_api_fbi` | `fullName` | string | — |
| `world_api_fbi` | `documentType` | enum | CC |
| `world_api_fbi` | `documentNumber` | string | 12345678 |
| `world_api_fbi` | `dateOfBirth` | DD/MM/YYYY | — |
| `world_api_fbi` | `expirationDate` | DD/MM/YYYY | — |
| `world_api_interpol` | `fullName` | string | — |
| `world_api_interpol` | `documentType` | enum | CC |
| `world_api_interpol` | `documentNumber` | string | 00000001 |
| `world_api_interpol` | `dateOfBirth` | DD/MM/YYYY | — |
| `world_api_interpol` | `expirationDate` | DD/MM/YYYY | — |

## Format notes

These fields follow the same `DD/MM/YYYY` shape even when the route does not publish a separate format string:

- `bolivia_api_identity_lookup.dateOfBirth`
- `brasil_api_criminal_history.dateOfBirth`
- `brasil_api_identity_lookup.dateOfBirth`
- `colombia_api_driver_basic` requires `documentType`, `documentNumber`, and `primerApellido` (RUNT).
- `colombia_api_identity_lookup_registraduria` accepts CC only, 5–10 digits.

All other date fields were confirmed from verifik-backend Joi `dateWithFormat("DD/MM/YYYY")` or equivalent route validation.
