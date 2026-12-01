# Third-party content and notices

The project's own data and text are under CC BY 4.0 (`LICENSES/CC-BY-4.0.txt`) and its code under Apache 2.0
(`LICENSE`). The content below belongs to others and stays under their terms.

## LOINC

Elements carry LOINC codes and LOINC long common names (and, for some answers such as the PHQ-2, GAD-2 and race answers, LOINC answer codes).

This material contains content from LOINC (http://loinc.org). LOINC is copyright © Regenstrief Institute, Inc. and the
Logical Observation Identifiers Names and Codes (LOINC) Committee and is available at no cost under the license at
http://loinc.org/license. LOINC® is a registered United States trademark of Regenstrief Institute, Inc.

## SNOMED CT

Elements carry a small number of SNOMED CT concept identifiers with their preferred terms, taken from the US edition
as distributed in the UMLS.

This material includes SNOMED Clinical Terms® (SNOMED CT®), which is used by permission of the International Health
Terminology Standards Development Organisation (IHTSDO). All rights reserved. SNOMED CT® was originally created by The
College of American Pathologists. "SNOMED" and "SNOMED CT" are registered trademarks of the IHTSDO.

Use of SNOMED CT is free in the United States and other IHTSDO member territories under the SNOMED CT Affiliate
License (https://www.nlm.nih.gov/healthit/snomedct/snomed_licensing.html). Users elsewhere should check their own
license before using these codes.

## UMLS

Codes were looked up in, and are re-checked against, the UMLS Metathesaurus release 2026AA from the U.S. National
Library of Medicine (NLM). Elements also carry UMLS concept identifiers (CUIs); each is shown with the LOINC or SNOMED CT
name listed on the same element. NLM has not reviewed or endorsed this project.

Vocabularies from the UMLS used here, and how much of each:

| UMLS source | Vocabulary | Present |
| --- | --- | --- |
| LNC | LOINC | Codes and names for the elements that list them; not the full vocabulary |
| SNOMEDCT_US | SNOMED CT, US edition | Concept identifiers and preferred terms for the elements that list them; not the full vocabulary |
| (Metathesaurus) | UMLS concept identifiers | CUIs for the elements that list them |

The UMLS license is at
https://www.nlm.nih.gov/research/umls/knowledge_sources/metathesaurus/release/license_agreement.html. Re-checking the
codes (`scripts/check_codes.py`) needs your own UMLS license and copy of the release.

## Question wording from other sources

- NHANES, NHIS and BRFSS questions are works of the US government and are in the public domain (17 U.S.C. 105).
- The VA military sexual trauma screening questions and the VA Personal Health Inventory are VA works; VA states that
  "government-produced materials appearing on this and other VA websites are not copyright protected"
  (https://department.va.gov/copyright-policy/).
- The hot flash severity definitions and severity score come from FDA documents, works of the US government
  (17 U.S.C. 105).
- PhenX Toolkit protocols: the toolkit states that its protocols are freely available.
- PHQ-2 and GAD-2 items: the holder states that no permission is required to reproduce, translate, display or
  distribute them (https://www.phqscreeners.com/select-screener). The Spanish items in `translations/es.json` are the
  holder's own Spanish for the USA forms, covered by the same statement.
- HRSA's UDS Manual and the USCDI (ASTP/ONC) are works of the US government (17 U.S.C. 105). Spanish taken from the
  NHIS and BRFSS Spanish questionnaires is public domain like the English.

Each element records its source, the item it came from, the license status, the page that states the terms and the
date that page was read.

## Licensed instruments

Instruments that need a license, or whose terms we could not find, appear only as reference elements: name, purpose,
citation and license status with the terms page. None of their items are reproduced here. Check each holder's terms
before use.

## Site font

The site loads Inter from Google Fonts. Inter is under the SIL Open Font License 1.1
(https://openfontlicense.org).
