# Model weights

Put the trained checkpoints here (they are not committed to git):

| File | Produced by | Used for |
|---|---|---|
| `forensicnet.pt` | `training/kaggle/train_forensicnet_kaggle.ipynb` | AI-generated image detection |
| `facenet_df.pt` | `training/kaggle/train_facenet_df_kaggle.ipynb` | Fake-face detection |

Paths can be overridden with the `FORENSICNET_WEIGHTS` and `FACENET_WEIGHTS` environment
variables, or downloaded at start-up from a URL with `FORENSICNET_URL` / `FACENET_URL`
(e.g. a GitHub Release asset). Without weights the engine still runs and reports
classical forensic evidence, with the verdict marked "uncertain".
