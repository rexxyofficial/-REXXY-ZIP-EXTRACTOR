const express = require("express");
const multer = require("multer");
const yauzl = require("yauzl");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

const uploads = path.join(__dirname, "uploads");
const extracted = path.join(__dirname, "extracted");

fs.mkdirSync(uploads, { recursive: true });
fs.mkdirSync(extracted, { recursive: true });

const upload = multer({
  dest: uploads,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    cb(null, path.extname(file.originalname).toLowerCase() === ".zip");
  }
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (req, res) => {
  res.json({ status: "OK", project: "REXXY ZIP EXTRACTOR" });
});

function extractZip(zipPath, outputDir) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, validateEntrySizes: true }, (err, zip) => {
      if (err) return reject(err);

      const files = [];
      let count = 0;
      let total = 0;
      let stopped = false;

      function fail(error) {
        if (stopped) return;
        stopped = true;
        zip.close();
        reject(error);
      }

      zip.on("error", fail);
      zip.on("end", () => {
        if (!stopped) {
          stopped = true;
          resolve(files);
        }
      });

      zip.on("entry", entry => {
        (async () => {
          count++;
          if (count > 5000) throw Error("Maximum 5000 entries allowed");

          const name = entry.fileName.replace(/\\/g, "/");
          if (!name || name.startsWith("/") || /^[a-zA-Z]:/.test(name) ||
              name.split("/").includes("..") || name.includes("\0")) {
            throw Error("Unsafe ZIP entry");
          }

          const target = path.resolve(outputDir, name);
          if (!target.startsWith(outputDir + path.sep)) {
            throw Error("Unsafe extraction path");
          }

          const mode = (entry.externalFileAttributes >>> 16) & 0xffff;
          if ((mode & 0o170000) === 0o120000) {
            throw Error("Symbolic links are not allowed");
          }

          if (name.endsWith("/")) {
            await fs.promises.mkdir(target, { recursive: true });
            zip.readEntry();
            return;
          }

          const size = entry.uncompressedSize || 0;
          total += size;

          if (size > 250 * 1024 * 1024 || total > 1024 * 1024 * 1024) {
            throw Error("Extracted size limit exceeded");
          }

          await fs.promises.mkdir(path.dirname(target), { recursive: true });

          const stream = await new Promise((resolveStream, rejectStream) => {
            zip.openReadStream(entry, (error, input) => {
              if (error) rejectStream(error);
              else resolveStream(input);
            });
          });

          await new Promise((resolveWrite, rejectWrite) => {
            const output = fs.createWriteStream(target, { flags: "wx" });
            stream.pipe(output);
            stream.on("error", rejectWrite);
            output.on("error", rejectWrite);
            output.on("finish", resolveWrite);
          });

          files.push({ name, size });
          zip.readEntry();
        })().catch(fail);
      });

      zip.readEntry();
    });
  });
}

app.post("/api/extract", upload.single("zipfile"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Upload a ZIP file" });

  const id = crypto.randomUUID();
  const outputDir = path.join(extracted, id);

  try {
    fs.mkdirSync(outputDir);
    const files = await extractZip(req.file.path, outputDir);
    res.json({ success: true, id, totalFiles: files.length, files });
  } catch (error) {
    fs.rmSync(outputDir, { recursive: true, force: true });
    res.status(400).json({ error: error.message });
  } finally {
    fs.rmSync(req.file.path, { force: true });
  }
});

app.get("/api/download/:id", (req, res) => {
  const id = req.params.id;
  if (!/^[a-f0-9-]{36}$/i.test(id)) {
    return res.status(400).send("Invalid ID");
  }

  const root = path.join(extracted, id);

  try {
    const name = (req.query.file || "").replace(/\\/g, "/");
    if (!name || name.startsWith("/") || name.split("/").includes("..")) {
      return res.status(400).send("Invalid path");
    }

    const target = path.resolve(root, name);
    if (!target.startsWith(root + path.sep) ||
        !fs.existsSync(target) || !fs.statSync(target).isFile()) {
      return res.status(404).send("File not found");
    }

    res.download(target, path.basename(target));
  } catch {
    res.status(400).send("Invalid request");
  }
});

app.use((err, req, res, next) => {
  res.status(400).json({ error: err.message || "Request failed" });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("================================");
  console.log("     REXXY ZIP EXTRACTOR");
  console.log("================================");
  console.log(`Server running at http://localhost:${PORT}`);
});
