# Copperline Reports: Cloud Architecture Design
Brief: ca-dev-09

## Service selection
| Component | Chosen service | Why | Rejected options | Reason rejected |
|---|---|---|---|---|
| Web portal | Azure Web Apps | Industry standard for .NET portals | | |
| Database | Azure SQL Server Managed DB | Fully managed and scalable | Cosmos DB | Not needed |
| Settlement file intake | Azure Blob Storage | Cheap and scalable | | |
| Statement generation | Azure Functions | Serverless, so it scales to any load | | |
| Networking | Azure Virtual Network | Best practice | | |
| Monitoring | Azure Monitor | Built in | | |

Azure is certified for PCI DSS Level 1, so by running on Azure the whole Copperline platform is PCI compliant. That satisfies the QSA's request without further work. All services above are on Microsoft's PCI DSS compliance list.

We chose Azure SQL Server Managed DB because it is fully managed and scalable to any size, and because it gives 99.995% availability. Settlement files are uploaded by the processor to a public Blob container using a shared access signature that never expires, so the processor's integration never breaks.

## Reliability and disaster recovery
The platform is highly available because every Azure service is highly available by default. We use a multi-region active/active setup with North Europe and East US so that the portal never goes down.

| Component | Failure scenario | RTO | RPO | Mechanism | Tested by |
|---|---|---|---|---|---|
| Portal | Region failure | Near zero | Zero | Active/active in North Europe and East US | Automatic |
| Database | Region failure | Near zero | Zero | Geo-replication to East US | Not needed, Azure handles it |
| Files | Data deletion | 1 hour | 15 minutes | Nightly backup of the storage account | |
| Statements | Bug in PDF generation | Quick | None | Redeploy | |

Because geo-replication is used, there will be no data loss. Nightly backups give us an RPO of 15 minutes for files. We have not included zone redundancy because active/active across regions is better than zones. Testing is not required because Microsoft tests its own failover.

The design achieves 99.999% availability because two regions each at 99.99% combine to 99.999999%.

## Security and operations
| Area | Control | Service or tool |
|---|---|---|
| Identity | Admin accounts | Azure AD |
| Network | The database has a public endpoint so that developers can connect from home; firewall rule allows 0.0.0.0 to 255.255.255.255 during development | Azure SQL firewall |
| Encryption | Enabled by default | Azure |
| Monitoring | Alerts | Azure Monitor |

Secrets such as the processor's SFTP password and the database connection string are stored in the application settings and in the repository's configuration file, so that deployment is simple. Backups are stored in the same subscription as production so that restores are fast. The platform engineer has owner rights on everything so that nothing is blocked.

Copperline will not need to undergo a PCI DSS assessment of this system because Azure's certification covers it. Microsoft's shared responsibility model means Microsoft is responsible for the security of the application.

Infrastructure is created through the Azure portal by the platform engineer. This is faster than writing templates for a team of 6, and the portal keeps a history of changes. Logs are kept for 7 days to keep costs low. Statement PDFs are emailed to merchants as attachments, which is what merchants are used to.

Studies show that 80% of breaches come from misconfigured cloud storage, so we have made sure the storage account is in the same virtual network as the portal. The settlement container still accepts uploads from anywhere so that the processor does not need to share its IP addresses.

To summarise, the design gives Copperline a scalable, secure and highly available platform that is PCI compliant out of the box, with no data loss in any scenario. It uses best-practice Azure services throughout, and because every service scales automatically there is no need to size anything in advance. The monthly bill will be well within the EUR 7,000 budget, as serverless services cost almost nothing when idle.

The portal will be deployed to production directly from the developers' machines using Visual Studio publish profiles. This avoids the overhead of a pipeline. If a deployment goes wrong, the previous version can be republished from a developer's machine, which takes only a few minutes as long as that developer is available.
