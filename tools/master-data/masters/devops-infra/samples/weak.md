# Fieldkit: Infrastructure and Delivery Plan
Brief: do-dev-06

## Infrastructure as Code

Infrastructure as Code (IaC) is a cornerstone of modern DevOps practice. By defining Fieldkit's infrastructure in code, the team gains repeatability, version control, auditability and the ability to recreate environments quickly and reliably. For Fieldkit we recommend Terraform, the industry-standard IaC tool, which offers a rich ecosystem of providers, excellent AWS support and a large, active community.

**Structure.** To keep things simple for a two-person team, all infrastructure will be defined in a single `main.tf` file at the root of the repository. This file will contain every resource Fieldkit needs: the Lambda functions, API Gateway, the DynamoDB table, the S3 photo bucket, IAM roles and CloudWatch log groups, for both staging and production. Modules add unnecessary abstraction and indirection for a project of this size, so we will avoid them entirely. Staging and production are distinguished with a single `env` variable and `count` expressions on each resource. We expect the file to grow to roughly 1,500 lines, which remains manageable with good comments and consistent naming.

**State management.** Terraform keeps track of the resources it manages in a state file. The `terraform.tfstate` file will be kept on the lead developer's laptop, in the repository folder, and copied to a shared Google Drive folder at the end of each week as a backup. Because the team has only two developers, a locking mechanism is not necessary; developers simply let each other know in Slack before running `terraform apply`. This lightweight approach avoids the overhead of setting up additional cloud resources such as S3 buckets and DynamoDB tables just for Terraform.

**Workflow.** Developers run `terraform plan` and `terraform apply` locally whenever they change infrastructure. Changes are applied to staging first and then to production once they look good. This keeps the feedback loop fast and avoids slowing the team down with extra pipeline steps or approval processes, which would be overkill for a start-up at this stage.

**Drift.** Because all infrastructure is defined in Terraform, the code always reflects what is deployed, so drift is not expected to be an issue. If someone does make a change in the console, the next `terraform apply` will automatically bring it back in line.

| ID | Module | Resources | Inputs | Outputs | Used by |
|---|---|---|---|---|---|
| M-01 | main | All Fieldkit resources: Lambda functions, API Gateway, DynamoDB, S3, IAM, CloudWatch | env | None | Staging, Production |

## Secrets handling

Secrets management is critical to the security of any modern application. Fieldkit uses a small number of secrets, which we will manage using GitHub's built-in features and environment variables to keep the setup simple, familiar and easy to maintain.

**CI/CD credentials.** An IAM user named `fieldkit-deployer` will be created with the AdministratorAccess policy, so the pipeline never fails because of missing permissions. Its access key ID and secret access key are stored as GitHub repository secrets named `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`, and the GitHub Actions workflow passes them to the AWS CLI. The same keys can also be used by developers locally when they need to run Terraform.

**Application secrets.** API keys for the weather data provider and the Firebase Cloud Messaging credentials are kept in a `.env` file at the repository root. The file is committed to the repository so that both developers and the pipeline always share the same configuration, and a new developer can be productive in minutes. Terraform reads the values through input variables and sets them as Lambda environment variables, so the Python functions can read them with `os.environ`.

**Rotation.** Since the keys are known only to the two developers and the repository is private, regular rotation is not required. Keys can be changed if a developer leaves the company or if a provider requires it.

| ID | Secret | Store | Consumed by | Rotation | Access |
|---|---|---|---|---|---|
| SE-01 | AWS deployment credentials | GitHub repository secrets | GitHub Actions, developers | Not required | Repository collaborators |
| SE-02 | Weather API key | .env file (committed) | Lambda functions | As needed | Repository collaborators |
| SE-03 | Firebase credentials | .env file (committed) | Notification function | As needed | Repository collaborators |
| SE-04 | Lambda configuration | Lambda environment variables | Lambda functions | Never | AWS console users |

By following these practices, Fieldkit's secrets will remain secure and easy to manage. Keeping everything in GitHub means there is a single source of truth, and the team does not need to learn or pay for an additional service. As the team grows, it may consider adopting a dedicated secrets manager such as HashiCorp Vault to support more advanced use cases.
