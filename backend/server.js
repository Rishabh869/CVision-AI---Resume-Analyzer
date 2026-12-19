const express = require("express");
const cors = require("cors");
const multer = require("multer");
const mammoth = require("mammoth");
const pdfParseModule = require("pdf-parse");
const path = require("path");
const mysql = require("mysql2/promise");
require("dotenv").config({path: path.join(__dirname, ".env")});


const app = express();
const PORT = process.env.PORT || 5000;

// MySQL Database Connection
const db = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 4000),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: {
        minVersion: "TLSv1.2"
    },
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Test MySQL Connection
db.getConnection()
    .then(connection => {
        console.log("MySQL Database Connected Successfully!");
        connection.release();
    })
    .catch(error => {
        console.log("MySQL Connection Failed:", error.message);
    });

app.use(cors());
app.use(express.json());

// Resume upload configuration
const storage = multer.memoryStorage();

const upload = multer({
    storage: storage,
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();

        if (ext === ".pdf" || ext === ".docx") {
            cb(null, true);
        } else {
            cb(new Error("Only PDF and DOCX files are allowed!"));
        }
    }
});

// PDF text extraction (supports different pdf-parse versions)
async function extractPDF(buffer) {
    const pdfParse = pdfParseModule.default || pdfParseModule;

    if (typeof pdfParse === "function") {
        const result = await pdfParse(buffer);
        return result.text;
    }

    if (pdfParseModule.PDFParse) {
        const parser = new pdfParseModule.PDFParse({
            data: buffer
        });

        try {
            const result = await parser.getText();
            return result.text;
        } finally {
            await parser.destroy();
        }
    }

    throw new Error("PDF parser is not configured correctly.");
}

// Extract resume text
async function extractResumeText(file) {
    const ext = path.extname(file.originalname).toLowerCase();

    if (ext === ".pdf") {
        return await extractPDF(file.buffer);
    }

    if (ext === ".docx") {
        const result = await mammoth.extractRawText({
            buffer: file.buffer
        });

        return result.value;
    }

    throw new Error("Unsupported file format.");
}

// Skills database
const skills = [
    "HTML", "CSS", "JavaScript", "React",
    "Node.js", "Express", "Java", "Python",
    "C++", "C", "SQL", "MySQL",
    "MongoDB", "PHP", "Git", "AWS",
    "Bootstrap", "TypeScript", "Angular",
    "Data Structures", "Machine Learning"
];

// Find matching skills
function findSkills(text) {
    return skills.filter(skill => {
        const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        const pattern = new RegExp(
            "(^|[^a-z0-9+#])" + escaped + "($|[^a-z0-9+#])",
            "i"
        );

        return pattern.test(text);
    });
}

// Detect important resume sections
function detectResumeSections(text) {

    const hasHeading = (pattern) => {
        const regex = new RegExp(
            "(^|\\n)\\s*(?:\\d+[.)]?\\s*)?(?:" +
            pattern +
            ")\\b",
            "i"
        );

        return regex.test(text);
    };

    return {
        education: hasHeading("education|academic background|qualifications?"),

        experience: hasHeading("experience|work experience|internship|work history|professional experience"),

        projects: hasHeading("projects|personal projects|academic projects"),

        certifications: hasHeading("certifications?|certificates?|courses|training")
    };
}

// Resume analysis API
app.post("/api/analyze", upload.single("resume"), async (req, res) => {
    try {
        const file = req.file;
        const jobDescription = req.body.jobDescription;

        if (!file) {
            return res.status(400).json({
                success: false,
                message: "Please upload your resume."
            });
        }

        if (!jobDescription || !jobDescription.trim()) {
            return res.status(400).json({
                success: false,
                message: "Please enter Job Description."
            });
        }

        // Extract resume text
        const resumeText = await extractResumeText(file);

        if (!resumeText || !resumeText.trim()) {
            return res.status(400).json({
                success: false,
                message: "Could not extract text from this resume."
            });
        }
        
        // Detect resume sections
        const sections = detectResumeSections(resumeText);

        // Detect skills
        const resumeSkills = findSkills(resumeText);
        const jobSkills = findSkills(jobDescription);

        // Compare skills
        const matchedSkills = jobSkills.filter(skill =>
            resumeSkills.includes(skill)
        );

        const missingSkills = jobSkills.filter(skill =>
            !resumeSkills.includes(skill)
        );

        // Calculate compatibility score
        const score = jobSkills.length > 0
            ? Math.round((matchedSkills.length / jobSkills.length) * 100)
            : 0;

        // Suggestions
        const suggestions = [];

        if (missingSkills.length > 0) {
            suggestions.push(
                "Consider developing these job-related skills: " +
                missingSkills.join(", ")
            );
        }

        if (!/project/i.test(resumeText)) {
            suggestions.push("Add relevant academic or personal projects.");
        }

        if (!/education/i.test(resumeText)) {
            suggestions.push("Add a clearly labelled Education section.");
        }

        if (!/experience/i.test(resumeText)) {
            suggestions.push("Add relevant internship or practical experience, if available.");
        }

        if (suggestions.length === 0) {
            suggestions.push("Keep your resume updated with relevant achievements.");
        }
        

        // Save analysis result in MySQL
        await db.execute(
            `INSERT INTO analysis_history
            (filename, job_description, score, matched_skills, missing_skills, sections)
        VALUES (?, ?, ?, ?, ?, ?)`,
    [
        req.file.originalname,
        jobDescription,
        score,
        JSON.stringify(matchedSkills),
        JSON.stringify(missingSkills),
        JSON.stringify(sections)
    ]
    );

        // Send results to frontend
        res.json({
            success: true,
            message: "Resume analyzed successfully!",
            score: score,
            matchedSkills: matchedSkills,
            missingSkills: missingSkills,
            sections: sections,
            suggestions: suggestions
        });

    } catch (error) {
        console.error("Analysis Error:", error);

        res.status(500).json({
            success: false,
            message: "Resume analysis failed. Please try another file."
        });
    }
});


// Get analysis history from MySQL
app.get("/api/history", async (req, res) => {
    try {
        const [rows] = await db.execute(
            "SELECT * FROM analysis_history ORDER BY created_at DESC"
        );

        res.json({
            success: true,
            history: rows
        });

    } catch (error) {
        console.error("History Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to fetch analysis history."
        });
    }
});


// Home route
app.get("/", (req, res) => {
    res.send("CVision AI Backend is Running!");
});

// Error handling
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        return res.status(400).json({
            success: false,
            message: err.code === "LIMIT_FILE_SIZE"
                ? "File size must be below 5 MB."
                : err.message
        });
        
    }

    res.status(400).json({
        success: false,
        message: err.message
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`CVision AI server running at http://localhost:${PORT}`);
});