# Deploy to Azure

This guide publishes the Graitec PLM Extensions on Azure App Service, using the Azure portal. GitHub then deploys every change of the selected branch automatically.

**You need**

- An Azure subscription with permission to create resources
- Administrator access to this GitHub repository
- Your app at [aps.autodesk.com](https://aps.autodesk.com/myapps) of type *Desktop, Mobile, Single-Page App*
- Administrator access to your Fusion Manage tenant

> **Never store secrets in this repository.** Passcodes, secrets and client details belong in the Azure settings described below. If the repository is public, everybody can read its files.

## 1. Create the web app

1. In the [Azure portal](https://portal.azure.com), select **Create a resource > Web App**.
2. Enter these values:

   | Field | Value |
   |---|---|
   | Publish | Code |
   | Runtime stack | Node 24 LTS |
   | Operating system | Linux |
   | Region | Close to your users |
   | Pricing plan | Basic B1 or higher |

3. Create the app and open it when finished.
4. Copy the **Default domain** shown on the **Overview** page. It is called `YOUR-DOMAIN` below.

## 2. Register the address with Autodesk

1. Open your app at [aps.autodesk.com](https://aps.autodesk.com/myapps).
2. Add the callback URL `https://YOUR-DOMAIN/callback`. Keep the existing ones if you still use them.
3. In Fusion Manage, make sure the Client ID of this app is allowed in the **General Settings** of your tenant.

## 3. Enter the settings

In the web app, open **Settings > Environment variables > App settings**, add the following and select **Apply**:

| Name | Value |
|---|---|
| `TENANT` | Name of your own tenant, without `.autodeskplm360.net` |
| `CLIENT_ID` | Client ID of your Autodesk app |
| `REDIRECT_URI` | `https://YOUR-DOMAIN/callback`, exactly as registered in step 2 |
| `DEFAULT_THEME` | `light`, `dark`, `black`, `fusion` or `blue` |
| `DATA_FOLDER` | `/home/data` |
| `SESSION_SECRET` | A long random text |
| `TENANTS_PASSCODE` | A strong passcode for the Client Tenants page |

Do not skip `DATA_FOLDER`. It keeps your clients, their settings and stored files outside of the app folder, which can be replaced by a new deployment.

Optional settings: `MONITORING_SECRET` unlocks server monitoring. `ADMIN_CLIENT_ID` and `ADMIN_CLIENT_SECRET` are needed for the User Settings Manager and the Outstanding Work Report.

## 4. Configure the server

Open **Settings > Configuration** and set:

| Setting | Value |
|---|---|
| Startup command (*Stack settings*) | `npm start` |
| Always On (*General settings*) | On |
| HTTPS Only (*General settings*) | On |

Keep the app at **one instance**. Sign-ins are held in memory, so users would be signed out at random with several instances.

## 5. Connect GitHub

1. On GitHub, open the **Actions** tab of this repository. If GitHub asks, enable workflows. They can be switched off in forked repositories.
2. In the web app, open **Deployment Center** and select **GitHub** as source. Authorize Azure if asked.
3. Select the organization, this repository and the branch containing this file.
4. As authentication type, select **User-assigned identity**.
5. Select **Save**. Azure adds a workflow file to the branch and starts the first deployment.
6. Wait until the workflow is completed in the **Actions** tab on GitHub.

## 6. Check the result

1. Open `https://YOUR-DOMAIN/landing`.
2. Open `https://YOUR-DOMAIN/navigator`, sign in with Autodesk and check that your workspaces are listed.
3. Open `https://YOUR-DOMAIN/tenants` and enter the passcode.
4. Add a tenant, restart the web app and check that the tenant is still listed. This confirms that `DATA_FOLDER` works.

## Add a client

1. Workspace IDs often differ between tenants. If so, create a settings file: open **Development Tools > SSH** in the web app and run the following commands with the name of your client:

   ```bash
   cp /home/site/wwwroot/settings/custom.js /home/data/settings/client-name.js
   vi /home/data/settings/client-name.js
   ```

2. Open `/tenants`, select **Add tenant** and choose this settings file.
3. Ask the client to allow your Client ID in the **General Settings** of their tenant.
4. Send them their link, for example `https://YOUR-DOMAIN/tenant/client-name`.

If you change a settings file later, restart the web app.

## Use your own domain

1. Add the domain in **Settings > Custom domains**. Azure offers a free certificate for it.
2. Add `https://your-own-domain/callback` to your Autodesk app.
3. Change `REDIRECT_URI` to the same address.

Use this address only from then on. Signing in does not work when opening the apps with the former one.

## Update and back up

- **Update:** push your changes to the selected branch. Users have to sign in again after each update or restart.
- **Back up:** save a copy of `/home/data`. It can contain client secrets, so store it safely.

## Troubleshooting

Messages of the server are shown in **Log stream** of the web app.

| Problem | Solution |
|---|---|
| Autodesk reports an invalid `redirect_uri` | `REDIRECT_URI` and the callback URL of your Autodesk app must be identical |
| *Application Error* is shown | Check the startup command `npm start`, the Node version (22.13 or higher) and the log stream |
| Sign-in works, but no data is shown | Allow the Client ID in the General Settings of the tenant and check the user's permissions |
| Apps open the wrong workspaces | Use a settings file with the workspace IDs of this client |
| Clients are gone after an update | Set `DATA_FOLDER` to `/home/data` and add them again |
| Page `/tenants` is locked | Set `TENANTS_PASSCODE` |
| Users are signed out at random | Reduce the number of instances to one |
| Log shows *File privkey.pem not available* | Ignore it, Azure provides the certificate |
