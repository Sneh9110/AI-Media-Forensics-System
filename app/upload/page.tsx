import { redirect } from "next/navigation"

/** The uploader lives on the home page; keep /upload working for old links. */
export default function UploadPage() {
  redirect("/")
}
