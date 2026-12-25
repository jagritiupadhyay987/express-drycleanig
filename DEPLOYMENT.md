# Deploying New Express Dry Cleaning Online (Vercel + Firebase)

Your bills, customers, garment rate list, and staff approvals are stored permanently in **Google Cloud Firebase Firestore** (project `unique-bonbon-500409-s8`). Because all data is stored in the cloud, your billing app runs as a fast static app on **Vercel** with zero local database files to lose on redeploy.

## 1. Deploy to Vercel
1. Push this project to a GitHub repository.
2. Go to [vercel.com/new](https://vercel.com/new) and import that repository.
3. Vercel automatically detects `vercel.json`:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**.

## 2. Allow Your Vercel Domain for Google Sign-In
1. Open the [Firebase Console](https://console.firebase.google.com/) and select project **`unique-bonbon-500409-s8`**.
2. Go to **Authentication → Settings → Authorized domains**.
3. Click **Add domain** and add your Vercel domain (for example `your-app.vercel.app`).

## 3. Sign In & Load Rates
1. Open your deployed site and click **Continue with Google** with the owner account (`jagritiupadhyay987@gmail.com`).
2. Open **Rate List** and click **Load Default 25 Rates** once to populate your editable garment catalog.
3. When a staff member signs in with Google, approve them under **Staff Accounts** before they can view bills or create orders.

## Local Preview Notes
- The previous local SQLite file remains untouched at `data/new_express.db` (it held two early test bills, `#10203` for `jag` and `#10204` for `upender`).
- Your permanent cloud database starts cleanly at Bill **`#10203`**.
