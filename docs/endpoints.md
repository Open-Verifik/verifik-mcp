# Verifik MCP endpoint catalog

Generated from `data/catalog-snapshot.json` (183 non-legacy endpoints).
Regenerate with:

```bash
node scripts/generate-endpoints-doc.mjs
```

Each row is one MCP tool when your account has access. Prices are per successful API call (USD credits).

## Argentina {#argentina}

**9** endpoints.

### background check

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `ar_certificate_verify` | Argentina - Criminal Record Certificate | `GET` `v2/ar/dnrec/antecedentes` | $0.30 |

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `argentina_api_company_lookup` | Argentina - Argentine Business Verification | `GET` `v2/ar/company` | $0.30 |

### health

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `argentina_api_medical_professional` | Argentina - Medical Professional | `GET` `v2/ar/cedula/medico-profesional` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `argentina_api_identity_lookup` | Argentina - Argentine Citizen | `GET` `v2/ar/cedula` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `argentina_api_vehicle` | Argentina - Argentina | `GET` `v2/ar/vehicle` | $0.30 |
| `argentina_api_buenos_aires_technical_inspection` | Argentina - Buenos Aires Technical Inspection | `GET` `v2/ar/buenos-aires/technical-inspection` | $0.30 |
| `argentina_api_buenos_aires_traffic_infractions` | Argentina - Buenos Aires Traffic Infractions | `GET` `v2/ar/buenos-aires/traffic-infractions` | $0.30 |
| `argentina_api_rto` | Argentina - RTO | `GET` `v2/ar/rto` | $0.30 |
| `argentina_api_vehicle_v3` | Argentina - Vehicle v3 | `GET` `v3/ar/vehicle` | $0.30 |

## Bolivia {#bolivia}

**5** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `bolivia_api_business_lookup` | Bolivia - Bolivian Business Verification | `GET` `v2/bo/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `bolivia_api_identity_lookup` | Bolivia - Bolivian Citizen | `GET` `v2/bo/cedula` | $0.30 |
| `bolivia_api_vehicle` | Bolivia - Vehicle Information | `GET` `v2/bo/vehicle` | $0.30 |
| `bolivia_api_voting_location` | Bolivia - Voting Location | `GET` `v2/bo/votacion` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `bolivia_api_vehicle_soat` | Bolivia - Vehicle SOAT | `GET` `v2/bo/vehicle-soat` | $0.60 |

## Brazil {#brazil}

**4** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `brasil_api_company_lookup` | Brazil - Business Verification (CNPJ) | `GET` `v2/br/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `brasil_api_identity_lookup` | Brazil - Brazilian Citizen | `GET` `v2/br/cedula` | $0.40 |

### judicial

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `brasil_api_criminal_history` | Brazil - Background Check (CPF) | `GET` `v2/br/background-check` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `brasil_api_vehicle` | Brazil - Vehicle Information | `GET` `v2/br/vehicle` | $0.30 |

## Canada {#canada}

**3** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `canada_api_company` | Canada - Canadian Business Verification | `GET` `v2/ca/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `canada_api_driver_license_ontario` | Canada - Ontario Driver License | `GET` `v2/ca/ontario/driver-license` | $0.40 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `canada_api_ontario_plate` | Canada - Ontario Plate Expiry | `GET` `v2/ca/ontario/plate` | $0.30 |

## Chile {#chile}

**12** endpoints.

### background check

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `cl_certificate_verify` | Chile - Civil Registry Certificate | `GET` `v2/cl/registro-civil/certificado` | $0.40 |

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `chile_api_business_lookup` | Chile - Business Validation | `GET` `v2/cl/company` | $0.40 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `chile_api_identity_lookup` | Chile - Chilean Citizen | `GET` `v2/cl/cedula` | $0.40 |
| `chile_api_validate` | Chile — Identity document validation | `GET` `v2/cl/validate/documents` | $0.40 |
| `chile_api_taxpayer_lookup` | Chile — Taxpayer (RUT) lookup | `GET` `v2/cl/taxpayer` | $0.40 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `chile_api_driver_license` | Chile - Driver License | `GET` `v2/cl/driver-license` | $0.60 |
| `chile_api_transport_vehicle` | Chile - Public Transport Vehicle | `GET` `v2/cl/transport-vehicle` | $0.40 |
| `chile_api_vehicle_stolen` | Chile - Stolen Vehicle | `GET` `v2/cl/vehicle-stolen` | $0.40 |
| `chile_api_vehicle` | Chile - Vehicle Information | `GET` `v2/cl/vehicle` | $0.40 |
| `chile_api_vehicle_soap` | Chile - Vehicle SOAP | `GET` `v2/cl/vehicle-soap` | $0.40 |
| `chile_api_vehicle_soap_plate` | Chile - Vehicle SOAP (by plate) | `GET` `v2/cl/vehicle-soap-plate` | $0.40 |
| `chile_api_vehicle_v3` | Chile - Vehicle Technical Review | `GET` `v3/cl/vehicle` | $0.40 |

## Colombia {#colombia}

**70** endpoints.

### background check

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_contraloria_certificate` | Colombia - Contraloría Certificate | `GET` `v2/co/contraloria/certificado` | $0.30 |
| `colombia_api_criminal_history` | Colombia - Disciplinary Records in Colombia (attorney's office) | `GET` `v2/co/procuraduria/antecedentes` | $0.30 |
| `api_colombia_contracts` | Colombia - Public Contracts | `GET` `v2/co/contracts` | $0.30 |
| `colombia_api_copnia` | COPNIA | `GET` `v2/co/copnia` | $0.20 |
| `colombia_api_copnia_license` | COPNIA LICENSE | `GET` `v2/co/copnia/matricula` | $0.20 |

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_dian` | Colombia - Colombia DIAN Verification | `GET` `v2/co/company/dian` | $0.30 |
| `colombia_api_dian_invoicer` | Colombia - Colombia Legal Invoicer Verification | `GET` `v2/co/company/dian/invoicer` | $0.30 |
| `colombia_api_rues_full_v3` | Colombia - RUES Complete Business Validation (v3) | `GET` `v3/co/rues-complete` | $0.40 |
| `colombia_api_rues_v3` | Colombia — RUES business lookup (v3) | `GET` `v3/co/rues` | $0.30 |

### certificates

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_sena` | Colombia - SENA Certificates | `GET` `v2/co/sena/certificados` | $0.30 |
| `colombia_api_min_trabajo_v3` | Colombia — Ministry of Labor certificates (v3) | `GET` `v3/co/ministerio-de-trabajo/certificados` | $0.30 |

### finance

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_delinquent_debtors` | Colombia — Delinquent debtors (BDME) | `GET` `v2/co/deudoresmorosos` | $0.30 |

### health

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_adres` | Colombia — ADRES affiliation | `GET` `v2/co/adres` | $0.30 |
| `colombia_api_affiliations` | Colombia — Health & social security affiliations | `GET` `v2/co/afiliaciones` | $0.30 |
| `colombia_api_rethus` | Professional Healthcare Physicians Verification | `GET` `v2/co/cedula/rethus` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_identity_lookup_by_name` | Colombia - Citizen Lookup by Name (SCCRC) | `GET` `v2/co/cedula/by-name` | $0.30 |
| `colombia_api_identity_lookup_procuraduria` | Colombia - Citizen Lookup via Procuraduría | `GET` `v2/co/procuraduria` | $0.30 |
| `colombia_api_identity_lookup_registraduria` | Colombia - Citizen Lookup via Registraduría (SCCRC) | `GET` `v2/co/cedula/registraduria` | $0.30 |
| `colombia_api_registraduria_serial` | Colombia - Civil Registry Lookup by Serial (SCCRC) | `GET` `v2/co/registraduria/serial` | $0.30 |
| `colombia_api_identity_lookup` | Colombia - Colombian Citizen | `GET` `v2/co/cedula` | $0.30 |
| `colombia_special_api_police_identity_lookup` | Colombia - Colombian Police Record Check | `GET` `v2/co/policia/consultar` | $0.30 |
| `colombia_inpec_lookup` | Colombia - INPEC Prison Records Check | `GET` `v2/co/inpec` | $0.30 |
| `colombia_api_registraduria_matrimonio` | Colombia - Marriage Civil Registry (SCCRC) | `GET` `v2/co/registraduria/matrimonio` | $0.40 |
| `colombia_api_police_rnmc_premium` | Colombia - Police RNMC premium (CC) | `GET` `v2/co/policia/rnmc/premium` | $1.20 |
| `colombia_api_rui` | Colombia - RUI Classification | `GET` `v2/co/rui` | $0.30 |
| `colombia_api_police_rnmc` | Colombia - Verify Police Compliance with Corrective Measures | `GET` `v2/co/policia/rnmc` | $0.30 |
| `colombia_api_identity_ce_foreigner_id` | Colombia — CE (Cédula de Extranjería) | `GET` `v2/co/foreigner-id/ce` | $0.30 |
| `colombia_api_judicial_records` | Colombia — Judicial records (court files / expedientes) | `GET` `v2/co/rama/juzgado/expedientes` | $0.30 |
| `colombia_api_identity_lookup_premium` | Colombia — National ID premium lookup (CC) | `GET` `v2/co/cedula/premium` | $2.00 |
| `colombia_api_identity_lookup_vigencia` | Colombia — National ID status (CC) | `GET` `v2/co/cedula/vigencia` | $0.10 |
| `colombia_api_identity_lookup_extra` | Colombia — National ID with extra data (CC) | `GET` `v2/co/cedula/extra` | $0.40 |
| `colombia_api_identity_pep_foreigner_id` | Colombia — PEP (Special Stay Permit) | `GET` `v2/co/foreigner-id/pep` | $0.30 |
| `colombia_pep_lookup` | Colombia — Politically exposed persons (PEP) lookup | `GET` `v2/co/politically-exposed-persons` | $0.30 |
| `colombia_api_identity_ppt_foreigner_id` | Colombia — PPT (Temporary Protection Permit) | `GET` `v2/co/foreigner-id/ppt` | $0.30 |
| `colombia_api_registraduria_certificate` | Colombia — Registraduría ID validity certificate (CC) | `GET` `v2/co/registraduria/certificado` | $0.30 |
| `colombia_sigep_by_number` | Colombia — SIGEP lookup by document | `GET` `v2/co/sigep/number` | $0.30 |
| `colombia_sigep_by_name` | Colombia — SIGEP lookup by full name | `GET` `v2/co/sigep/name` | $0.30 |
| `ip_lookup` | IP Geolocation Lookup | `GET` `v2/ip-lookup` | $0.30 |

### judicial

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_lawyers_certificate` | Colombia - Certificate of Validity for Legal Professionals | `GET` `v2/co/rama/certificado/vigencia` | $0.30 |
| `colombia_api_judicial_process_details` | Colombia - Retrieve Details of a Legal Process by Number | `GET` `v2/co/rama/proceso` | $0.30 |
| `colombia_api_judicial_processes` | Colombia — Judicial processes | `GET` `v2/co/rama/procesos` | $0.30 |
| `colombia_api_lawyers` | Colombia — Lawyer lookup | `GET` `v2/co/rama/abogados` | $0.30 |

### military

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_military_situation` | Colombia — Military service status | `GET` `v2/co/situacion-militar` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_bogota_taxi_driver_card` | Colombia - Bogotá Taxi Driver by Card | `GET` `v2/co/bogota/taxi-drivers/card` | $0.30 |
| `colombia_bogota_taxi_plate` | Colombia - Bogotá Taxi Driver Information by Plate | `GET` `v2/co/bogota/taxi-drivers/plate` | $0.30 |
| `colombia_api_vehicle_sinister_fasecolda_by_plate` | Colombia - Claims Verification | `GET` `v2/co/fasecolda/sinister` | $0.40 |
| `colombia_api_vehicle_fines_medellin` | Colombia - Medellin Transit Fines | `GET` `v2/co/medellin/vehicle/fines` | $0.30 |
| `colombia_api_pico_placa` | Colombia - Pico y Placa | `GET` `v2/co/vehiculo/pico-y-placa` | $0.30 |
| `colombia_api_driver_basic` | Colombia - RUNT - Driver's License (Basic) | `GET` `v3/co/runt/conductor` | $0.30 |
| `colombia_api_driver` | Colombia - RUNT - Driver's License (Premium) | `GET` `v2/co/runt/conductor` | $0.60 |
| `colombia_api_simit_agreements` | Colombia - SIMIT - Agreements | `GET` `v2/co/simit/acuerdos` | $0.30 |
| `colombia_api_simit_subpoenas` | Colombia - SIMIT - Fines | `GET` `v2/co/simit/comparendos` | $0.30 |
| `colombia_api_simit_complete` | Colombia - SIMIT - General query by identification document | `GET` `v2/co/simit/consultar` | $0.30 |
| `colombia_api_simit_plate` | Colombia - SIMIT - General query by plate number | `GET` `v2/co/simit/consultar/placa` | $0.30 |
| `colombia_api_simit_suspensions` | Colombia - SIMIT - License suspensions | `GET` `v2/co/simit/suspensiones` | $0.30 |
| `colombia_api_simit_resolutions` | Colombia - SIMIT - Resolutions | `GET` `v2/co/simit/resoluciones` | $0.30 |
| `colombia_api_simit_subpoenas_details` | Colombia - SIMIT Subpoena Details | `GET` `v2/co/simit/comparendo` | $0.30 |
| `colombia_api_vehicle_complete_by_plate_simplified` | Colombia - Simplified Vehicle Records by Plate in RUNT | `GET` `v2/co/runt/vehicle-by-plate-simplified` | $0.30 |
| `colombia_api_sisconmp` | Colombia - SISCONMP Training Records | `GET` `v2/co/sisconmp/trainings` | $0.30 |
| `colombia_api_vehicle` | Colombia - SOAT and RTM Validation in RUNT | `GET` `v2/co/runt/vehiculo` | $0.30 |
| `colombia_api_vehicle_tax` | Colombia - Taxes in Bogotá | `GET` `v2/co/bogota/vehicle/tax` | $0.30 |
| `colombia_api_vehicle_accidentality_bogota` | Colombia - Vehicle Accidentality | `GET` `v2/co/bogota/vehicle/accidentality` | $0.30 |
| `colombia_api_vehicle_fines_bogota` | Colombia - Vehicle Fines Check | `GET` `v2/co/bogota/vehicle/fines` | $0.30 |
| `colombia_api_runt_owners` | Colombia - Vehicle Owners | `GET` `v2/co/runt/propietarios` | $6.00 |
| `colombia_api_vehicle_complete_by_plate` | Colombia - Vehicle Records by Plate | `GET` `v2/co/runt/vehicle-by-plate` | $0.40 |
| `colombia_api_runt_vehicle_by_plate_only` | Colombia - Vehicle Records by Plate Only | `GET` `v2/co/runt/vehicle-by-plate-only` | $2.00 |
| `colombia_api_vehicle_complete_by_vin` | Colombia - Vehicle Records by VIN | `GET` `v2/co/runt/vehicle-by-vin` | $0.30 |
| `colombia_api_vehicle_valores_fasecolda_by_code` | Colombia - Vehicle Values by Code | `GET` `v2/co/fasecolda/values-by-code` | $0.30 |
| `colombia_api_vehicle_valores_fasecolda_by_plate` | Colombia - Vehicle Values by Plate | `GET` `v2/co/fasecolda/values-by-plate` | $0.40 |

### voting

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `colombia_api_registraduria_voting` | Colombia - Retrieve Voting Information for Colombian Citizens | `GET` `v2/co/registraduria/votacion` | $0.30 |

## Costa Rica {#costa-rica}

**5** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `costa_rica_api_business_lookup` | Costa Rica - Costa Rican Business Verification (NITE) | `GET` `v2/cr/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `costa_rica_api_identity_lookup` | Costa Rica - Costa Rican Citizen (CCCR) | `GET` `v2/cr/cedula` | $0.30 |
| `costa_rica_api_vehicle` | Costa Rica - Vehicle Information | `GET` `v2/cr/vehicle` | $0.30 |
| `costa_rica_api_voting_location` | Costa Rica - Voting Location | `GET` `v2/cr/votacion` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `costa_rica_api_traffic_infractions` | Costa Rica - Traffic Infractions | `GET` `v2/cr/traffic-infractions` | $0.30 |

## Ecuador {#ecuador}

**6** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `ecuador_api_company_lookup` | Ecuador - Ecuadorian Business Verification | `GET` `v2/ec/company` | $0.30 |
| `ecuador_api_company_lookup_v3` | Ecuador - Ecuadorian Business Verification (v3) | `GET` `v3/ec/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `ecuador_api_identity_lookup` | Ecuador - Ecuadorian Citizen | `GET` `v2/ec/cedula` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `ecuador_api_vehicle_fines` | Ecuador - Vehicle Fines | `GET` `v2/ec/vehiculo/placa/multas` | $0.30 |
| `ecuador_api_vehicle` | Ecuador - Vehicle Verification | `GET` `v2/ec/vehiculo/placa` | $0.30 |
| `ecuador_api_vehicle_v3` | Ecuador - Vehicle Verification | `GET` `v3/ec/vehiculo/placa` | $0.20 |

## El Salvador {#el-salvador}

**1** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `el_salvador_api_identity_lookup` | El Salvador - Salvadoran Citizen | `GET` `v2/sv/dui` | $0.30 |

## Guatemala {#guatemala}

**2** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `guatemala_api_identity_extra_lookup` | Guatemala - Guatemala Extra | `GET` `v2/gt/cedula/extra` | $0.30 |
| `guatemala_api_identity_lookup` | Guatemala - Guatemalan Citizen | `GET` `v2/gt/cedula` | $0.30 |

## Honduras {#honduras}

**2** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `honduras_api_identity_lookup` | Honduras - Honduran Citizen | `GET` `v2/hn/cedula` | $0.30 |
| `honduras_api_voting_location` | Honduras - Voting Location | `GET` `v2/hn/votacion` | $0.30 |

## India {#india}

**2** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `india_api_epic_lookup` | India - India EPIC (Voter ID) — Person & Name Lookup \| Verifik | `GET` `v2/in/epic` | $0.30 |
| `india_api_epic_voting_lookup` | India - India EPIC (Voter ID) — Polling & voting location \| Verifik | `GET` `v2/in/epic/votacion` | $0.30 |

## Mexico {#mexico}

**5** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `mexico_api_company` | Mexico - Mexican Business Verification | `GET` `v2/mx/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `mexico_api_ine_ocr` | Mexico - INE OCR | `POST` `v2/mx/ine/ocr` | $0.40 |
| `mexico_api_ine_validate` | Mexico - INE Validation | `GET` `v2/mx/ine` | $0.40 |
| `mexico_identity_lookup` | Mexico - Mexican Citizen | `GET` `v2/mx/curp` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `mexico_api_vehicle` | Mexico - Mexico | `GET` `v2/mx/vehiculo/placa` | $0.30 |

## Panama {#panama}

**2** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `panama_api_business_lookup` | Panama - Panamanian Business Verification | `GET` `v2/pa/company` | $1.00 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `panama_api_identity_lookup` | Panama - Panamanian Citizen | `GET` `v2/pa/cedula` | $1.00 |

## Paraguay {#paraguay}

**3** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `paraguay_api_business_lookup` | Paraguay - Paraguayan Business Verification | `GET` `v2/py/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `paraguay_api_identity_lookup` | Paraguay - Paraguayan Citizen | `GET` `v2/py/cic` | $0.30 |
| `paraguay_api_vehicle` | Paraguay - Vehicle Information | `GET` `v2/py/vehicle` | $0.30 |

## Peru {#peru}

**8** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `peru_api_company_lookup_v3` | Peru - Peruvian Business Verification | `GET` `v3/pe/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `peru_api_identity_ce_foreigner_id` | Peru - Foreigner ID | `GET` `v2/pe/foreigner-id/ce` | $0.30 |
| `peru_identity_extra_lookup_v3` | Peru - Full ID | `GET` `v3/pe/cedula/extra` | $0.50 |
| `peru_identity_lookup_v3` | Peru - Peru | `GET` `v3/pe/cedula` | $0.50 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `peru_api_driver_license_lookup` | Peru - Driver License | `GET` `v2/pe/driver-license` | $0.30 |
| `peru_api_vehicle` | Peru - Vehicle Information | `GET` `v2/pe/vehiculo/placa` | $0.30 |
| `peru_api_vehicle_v3` | Peru - Vehicle Information | `GET` `v3/pe/vehiculo/placa` | $0.30 |
| `peru_api_vehicle_soat` | Peru - Vehicle Insurance | `GET` `v2/pe/vehiculo/soat` | $0.30 |

## República Dominicana {#republica-dominicana}

**1** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `republica_dominicana_api_citizen_lookup` | República Dominicana - Dominican Citizen | `GET` `v2/do/cedula` | $0.30 |

## Spain {#spain}

**3** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `spain_api_company_lookup` | Spain - Spanish Business Verification | `GET` `v2/es/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `spain_api_identity_lookup` | Spain - Spanish Citizen | `GET` `v2/es/cedula` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `spain_api_vehicle_lookup` | Spain - Spain | `GET` `v2/es/vehicle` | $0.30 |

## United States {#united-states}

**4** endpoints.

### business

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `usa_api_company` | United States - United States Business Verification | `GET` `v2/usa/company` | $0.30 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `usa_api_driver_license_lookup` | United States - Florida Driver License | `GET` `v2/usa/florida/driver-license` | $0.30 |
| `usa_api_ssn` | United States - United States SSN Verification | `GET` `v2/usa/ssn` | $0.30 |

### transit

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `usa_api_vehicle_lookup_by_vin` | United States - Vehicle by VIN | `GET` `v2/usa/vehicle-by-vin` | $0.30 |

## Uruguay {#uruguay}

**1** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `uruguay_api_identity_lookup` | Uruguay - Uruguayan Citizen | `GET` `v2/uy/cedula` | $0.30 |

## Venezuela {#venezuela}

**2** endpoints.

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `venezuela_foreigner_api` | Venezuela - Foreigner ID (CEVE) | `GET` `v2/ve/foreigner-id` | $0.30 |
| `venezuela_api_identity_lookup` | Venezuela - Venezuelan Citizen (CCVE) | `GET` `v2/ve/cedula` | $0.30 |

## Worldwide {#world}

**33** endpoints.

### AntiSpoofing

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `face_recognition_collections` | Global - Create Face Collection | `POST` `v2/face-recognition/collections` | $0.00 |
| `face_recognition_persons` | Global - Create Face Person | `POST` `v2/face-recognition/persons` | $0.03 |
| `face_recognition_persons_live` | Global - Create Face Person With Liveness | `POST` `v2/face-recognition/persons/search-live-face` | $0.43 |
| `face_recognition_persons_delete` | Global - Delete Face Person | `DELETE` `v2/face-recognition/persons/@monitor.personId` | $0.00 |
| `face_recognition_liveness` | Global - Liveness Detection | `POST` `v2/face-recognition/liveness` | $0.40 |
| `face_recognition_liveness_score` | Global - Liveness Score (OpenCV) | `POST` `v2/face-recognition/liveness-score` | $0.40 |

### OCR

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `ocr_scan_gpt` | OCR Document Scan Prompt | `POST` `v2/ocr/scan-gpt` | $0.07 |
| `ocr_scan_studio` | OCR Document Scan Studio | `POST` `v2/ocr/scan-studio` | $0.10 |

### Search

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `face_recognition_detect_face` | Face Detection | `POST` `v2/face-recognition/face-validation` | $0.01 |
| `face_recognition_detect` | Global - Face Detection | `POST` `v2/face-recognition/detect` | $0.03 |
| `face_recognition_search` | Global - Face Search (1:N) | `POST` `v2/face-recognition/search` | $0.03 |
| `face_recognition_search_active_user` | Global - Face Search 1:N (Active User) | `POST` `v2/face-recognition/search-active-user` | $1.00 |
| `face_recognition_search_crops` | Global - Face Search 1:N (Crops) | `POST` `v2/face-recognition/search/crops` | $0.03 |
| `face_recognition_search_live_face` | Global - Face Search 1:N (Live) | `POST` `v2/face-recognition/search-live-face` | $0.43 |
| `face_recognition_verify` | Global - Verify Face (1:1 vs enrolled person) | `POST` `v2/face-recognition/verify` | $0.03 |

### background check

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `world_api_dea` | Global - DEA Background Check | `GET` `v2/dea` | $0.30 |
| `world_api_europol` | Global - Europol Background Check | `GET` `v2/europol` | $0.30 |
| `world_api_fbi` | Global - FBI Background Check | `GET` `v2/fbi` | $0.30 |
| `world_api_interpol` | Global - Interpol Background Check | `GET` `v2/interpol` | $0.30 |
| `world_api_ofac` | Global - OFAC Background Check | `GET` `v2/ofac` | $0.30 |
| `world_api_onu` | Global - ONU Background Check | `GET` `v2/onu` | $0.30 |

### email

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `communication_global_email_otp` | Email OTP | `GET` `v2/communication/email` | $0.01 |

### faceVerification

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `face_recognition_compare` | Global - Face Comparison | `POST` `v2/face-recognition/compare` | $0.03 |
| `face_recognition_compare_live` | Global - Face Comparison (Live) | `POST` `v2/face-recognition/compare-live` | $0.40 |
| `face_recognition_compare_with_liveness` | Global - Face Comparison With Liveness | `POST` `v2/face-recognition/compare-with-liveness` | $0.40 |

### identity

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `zelf_proofs` | Global - Encrypt HumanID | `POST` `v2/zelf-proof/encrypt` | $0.84 |
| `zelf_proof_liveness_active_user` | Zelf Proof with Liveness (Active user) | `GET` `v2/zelf-proof/encrypt-with-liveness-active-user` | $0.40 |

### look ups

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `world_api_phone_lookup` | Global - Phone Lookup | `GET` `v2/look-ups/phone` | $0.30 |

### messaging

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `communication_global_messaging_whatsapp` | Global - WhatsApp Messaging | `GET` `v2/communication/whatsapp` | $0.02 |
| `communication_messaging_sms` | SMS Messaging | `GET` `v2/communication/sms` | $0.10 |

### payments

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `credit_intent` | Credit Purchase Intent | `GET` `v2/credit-intents` | $1.00 |
| `credit_intent_kyc_passwordless` | KYC Passwordless Credit Intent | `GET` `v2/credit-intents/kyc-passwordless` | $0.21 |

### verification

| Tool | Description | Method & path | Price |
| --- | --- | --- | --- |
| `document_liveness` | Document Liveness Detection | `POST` `document-liveness` | $0.24 |
