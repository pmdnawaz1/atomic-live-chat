package expo.modules.pdfrender

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

/**
 * Renders PDF pages to PNG files in the app cache directory using the
 * platform PdfRenderer (API 21+; minSdk is 24). The JS side OCRs the pages
 * with on-device ML Kit and feeds the text to the chat as context.
 */
class PdfRenderModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ExpoPdfRender")

    AsyncFunction("renderPages") { uriString: String, maxPages: Int, scale: Double ->
      val context =
        appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "No React context", null)
      val uri = Uri.parse(uriString)
      val fd =
        try {
          context.contentResolver.openFileDescriptor(uri, "r")
        } catch (e: Exception) {
          throw CodedException("ERR_OPEN_PDF", "Cannot open PDF: ${e.message}", e)
        } ?: throw CodedException("ERR_OPEN_PDF", "Cannot open PDF: no file descriptor", null)
      val out = mutableListOf<String>()
      var total = 0
      try {
        val renderer =
          try {
            PdfRenderer(fd)
          } catch (e: Exception) {
            throw CodedException(
              "ERR_BAD_PDF",
              "Not a readable PDF (it may be encrypted): ${e.message}",
              e,
            )
          }
        renderer.use {
          total = it.pageCount
          val count = minOf(total, maxPages.coerceAtLeast(1))
          repeat(count) { i ->
            it.openPage(i).use { page ->
              val w = (page.width * scale).toInt().coerceAtLeast(1)
              val h = (page.height * scale).toInt().coerceAtLeast(1)
              val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
              try {
                bmp.eraseColor(Color.WHITE)
                page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                val file = File(context.cacheDir, "pdfrender-p${i}-${System.currentTimeMillis()}.png")
                FileOutputStream(file).use { fos ->
                  if (!bmp.compress(Bitmap.CompressFormat.PNG, 100, fos)) {
                    throw CodedException("ERR_RENDER", "Failed to encode page ${i + 1}", null)
                  }
                }
                out.add(file.absolutePath)
              } finally {
                bmp.recycle()
              }
            }
          }
        }
      } finally {
        try {
          fd.close()
        } catch (_: Exception) {
          // Best effort; the renderer is already closed.
        }
      }
      mapOf("pages" to out, "totalPages" to total)
    }
  }
}
