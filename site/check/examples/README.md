# Example files

Public data dictionaries behind the example buttons on the Check your study page. Metadata only: variable names,
descriptions and answer codes, no subject-level data.

| File | Source | Retrieved |
| --- | --- | --- |
| `nhanes-2017-2018-rhq_j.csv` | NHANES 2017-2018 reproductive health questionnaire codebook (CDC, public domain), https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/RHQ_J.htm, written as a CSV of variable, label, question and answers from `evidence/crosswalk/nhanes_rhq_variables.json` | 2026-11-30 |
| `mesa-exam1-main.data_dict.xml` | MESA Exam 1 public data dictionary, dbGaP study phs000209, dataset pht001116.v10, https://ftp.ncbi.nlm.nih.gov/dbgap/studies/phs000209/phs000209.v13.p3/pheno_variable_summaries/phs000209.v13.pht001116.v10.MESA_Exam1Main.data_dict.xml (line endings set to LF) | 2026-11-30 |
| `whi-form31-reproductive-history.data_dict.xml` | Women's Health Initiative Form 31, Reproductive History, public data dictionary, dbGaP study phs000200, dataset pht001000.v7, https://ftp.ncbi.nlm.nih.gov/dbgap/studies/phs000200/phs000200.v12.p3/pheno_variable_summaries/phs000200.v12.pht001000.v7.f31_rel1.data_dict.xml | 2026-12-01 |
| `swan-phenotypes-baseline.data_dict.xml` | Study of Women's Health Across the Nation (SWAN) Repository, baseline phenotypes, public data dictionary, dbGaP study phs001470, dataset pht008167.v1, https://ftp.ncbi.nlm.nih.gov/dbgap/studies/phs001470/phs001470.v1.p1/pheno_variable_summaries/phs001470.v1.pht008167.v1.CIDR_SWAN_Phenotypes_Baseline.data_dict.xml | 2026-12-01 |

`scripts/check_study/fetch.py` downloads them again; `scripts/check_study/data/sources.json` records each file's
SHA-256. Every public dictionary of WHI, SWAN, MESA and CARDIA is checked in `../cohorts.json`
(`scripts/check_study/cohorts.mjs`).
