# Example files

Public data dictionaries behind the two example buttons on the Check your study page. Metadata only: variable names,
descriptions and answer codes, no subject-level data.

| File | Source | Retrieved |
| --- | --- | --- |
| `nhanes-2017-2018-rhq_j.csv` | NHANES 2017-2018 reproductive health questionnaire codebook (CDC, public domain), https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/RHQ_J.htm, written as a CSV of variable, label, question and answers from `evidence/crosswalk/nhanes_rhq_variables.json` | 2026-11-30 |
| `mesa-exam1-main.data_dict.xml` | MESA Exam 1 public data dictionary, dbGaP study phs000209, dataset pht001116.v10, https://ftp.ncbi.nlm.nih.gov/dbgap/studies/phs000209/phs000209.v13.p3/pheno_variable_summaries/phs000209.v13.pht001116.v10.MESA_Exam1Main.data_dict.xml (line endings set to LF) | 2026-11-30 |

`scripts/check_study/fetch.py` downloads both again; `scripts/check_study/data/sources.json` records each file's
SHA-256.
