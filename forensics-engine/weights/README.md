# Model weights

| File | Status | Produced by | Used for |
|---|---|---|---|
| `forensicnet.pt` | **committed** (18 MB, trained 21 Dec 2026, test accuracy 94.35 %) | `training/kaggle/train_forensicnet_kaggle.ipynb` | AI-generated image detection |
| `facenet_df.pt` | **committed** (18 MB, trained 21 Dec 2026, test accuracy 99.54 %) | `training/kaggle/train_facenet_df_kaggle.ipynb` | Fake-face detection |

The engine loads these files automatically, and the Docker image copies this folder in,
so a deployment needs no extra step. Paths can be overridden with `FORENSICNET_WEIGHTS` /
`FACENET_WEIGHTS`, or downloaded at start-up with `FORENSICNET_URL` / `FACENET_URL`.
Without a checkpoint the engine still runs and reports classical forensic evidence with an
"uncertain" verdict.
