# Stayhaven Price Recommendations: ML Pipeline Design
Brief: ml-dev-10

## Retraining

The demand model forecasts final room-nights sold per hotel, room type and stay night from the bookings on the books at each lead time; a pricing step then picks the nightly price that maximises expected revenue within each hotel's floor and ceiling. Recommendations for the next 180 days are scored every night.

To keep the model close to what the revenue managers want, the training target is the final price each manager set for each stay night, including overrides. The more managers override, the faster the model learns their preferences.

| ID | Trigger | Condition | Action | Max frequency |
|---|---|---|---|---|
| RT-01 | Scheduled | Daily 01:00 Europe/Madrid | Retrain the demand model and deploy it straight to Production so the nightly recommendations always use the newest model | As needed |
| RT-02 | Performance | When forecast accuracy drops | Retrain the demand model and replace Production | As needed |
| RT-03 | Drift | MN-02 (competitor rate PSI against the training set reference) breached | Retrain the demand model; pass PG-01 to PG-03 | 1 per 2 weeks |
| RT-04 | Manual | Ticket from the analyst, for example after a renovation or a booking system change | Full retrain with a fresh hyperparameter search; pass PG-01 to PG-04 | 2 per month |

Nightly retraining means the gates are not needed for RT-01 and RT-02: a model trained last night on one more day of data cannot be much worse than yesterday's, and the revenue managers will notice any bad price when they review the recommendations.

Each run trains on whatever booking history the MySQL extract holds that night, so the window grows by one day each time and no run records which rows it used.

MN-05, the revenue managers' override rate, also feeds the training data directly, because overridden prices become new labels the next night.

## Cost

Prices below are the exact AWS prices for the Europe (Spain) region, quoted in US dollars because that is how AWS lists them.

The design uses a managed Airflow environment for orchestration and a GPU real-time endpoint so recommendations can be recomputed at any moment if a revenue manager asks. Competitor rate data is bought by the hotels' commercial team and is therefore left out of this table.

| Item | Basis | Monthly cost (USD) |
|---|---|---|
| Amazon MWAA environment, small | 730 h × USD 0.49 | 357.70 |
| SageMaker real-time endpoint, ml.g4dn.xlarge, always on | 730 h × USD 0.736 | 573.28 |
| Nightly retraining on SageMaker training jobs | 30 runs × 1 h × USD 0.23 | 6.90 |
| MLflow tracking server on a small EC2 instance | 730 h × USD 0.02 | 14.60 |
| Amazon S3 storage for extracts, features and models | 100 GB × USD 0.025 | 2.50 |
| CloudWatch logs and alarms | 20 GB × USD 0.60 | 12.00 |
| Secrets Manager | 3 secrets × USD 0.40 | 1.20 |
| Total | Sum of the rows above | 950.00 |

The Total is below the 1,200 budget, leaving room for growth. The always-on endpoint gives revenue managers instant answers, and MWAA saves the analyst from writing schedules by hand. With the endpoint and MWAA in place, the external developer 2 days a week has a modern, scalable platform to extend after the summer season starts in 4 months.

Because the team is small, nobody needs to review this table again until the first invoice arrives; AWS prices rarely change. Any extra spend later can come out of the hotels' marketing budget.
