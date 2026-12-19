async function uploadResume() {

    const file = document.getElementById("resume").files[0];
    const jobDescription = document.getElementById("jobDescription").value;
    const message = document.getElementById("message");

    // File validation
    if (!file) {
        message.innerHTML = "Please upload your resume!";
        message.style.color = "#ff6b6b";
        return;
    }

    const allowedFormats = [".pdf", ".docx"];
    const fileName = file.name.toLowerCase();

    if (!allowedFormats.some(format => fileName.endsWith(format))) {
        message.innerHTML = "Only PDF and DOCX files are allowed!";
        message.style.color = "#ff6b6b";
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        message.innerHTML = "File size must be below 5 MB!";
        message.style.color = "#ff6b6b";
        return;
    }

    if (jobDescription.trim() === "") {
        message.innerHTML = "Please enter Job Description!";
        message.style.color = "#ff6b6b";
        return;
    }

    // Prepare data
    const formData = new FormData();
    formData.append("resume", file);
    formData.append("jobDescription", jobDescription);

    message.innerHTML = "Analyzing your resume...";
    message.style.color = "#60a5fa";

    try {
        const response = await fetch(
            "https://cvision-ai-backend-eb14.onrender.com/api/analyze",
            {
                method: "POST",
                body: formData
            }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || "Analysis failed!");
        }

        // Display ATS Score
        document.getElementById("atsScore").innerText =
            data.score + "%";

        document.getElementById("scoreMessage").innerText =
            data.score >= 70
                ? "Good compatibility with the job description!"
                : "Consider improving your job-related skills.";

        // Display matched skills
        document.getElementById("matchedSkills").innerText =
            data.matchedSkills.length
                ? data.matchedSkills.join(", ")
                : "No matching skills found";

        // Display missing skills
        document.getElementById("missingSkills").innerText =
            data.missingSkills.length
                ? data.missingSkills.join(", ")
                : "No missing skills found";

        
        // Display resume section analysis
        document.getElementById("educationStatus").innerText =
        data.sections.education ? "Present" : "Missing";

        document.getElementById("experienceStatus").innerText =
        data.sections.experience ? "Present" : "Missing";

        document.getElementById("projectsStatus").innerText =
        data.sections.projects ? "Present" : "Missing";

        document.getElementById("certificationsStatus").innerText =
        data.sections.certifications ? "Present" : "Missing";
        
        // Display suggestions
        const suggestions = document.getElementById("suggestions");
        suggestions.innerHTML = "";

        data.suggestions.forEach(item => {
            const li = document.createElement("li");
            li.textContent = item;
            suggestions.appendChild(li);
        });

        // Show results
        document.getElementById("results").style.display = "block";

        document.getElementById("results").scrollIntoView({
            behavior: "smooth"
        });

        message.innerHTML = "Resume analyzed successfully!";
        message.style.color = "#60a5fa";

    } catch (error) {
        message.innerHTML = error.message;
        message.style.color = "#ff6b6b";
        console.error(error);
    }
}

    function downloadReport() {
    const results = document.getElementById("results");

    if (!results) {
        alert("Analysis results not found!");
        return;
    }

    const reportWindow = window.open("", "_blank");

    if (!reportWindow) {
        alert("Please allow pop-ups to download the report.");
        return;
    }

    const reportDocument = reportWindow.document;

    reportDocument.title = "CVision AI Analysis Report";

    const style = reportDocument.createElement("style");
    style.textContent = `
        body {
            font-family: Arial, sans-serif;
            padding: 25px;
            color: #17243b;
        }
        h1 {
            text-align: center;
            color: #2563eb;
        }
        .results-section {
            display: block !important;
        }
        .result-card, .suggestion-card {
            border: 1px solid #aaa;
            padding: 15px;
            margin: 12px 0;
            border-radius: 8px;
        }
        button {
            display: none !important;
        }
    `;

    reportDocument.head.appendChild(style);

    const heading = reportDocument.createElement("h1");
    heading.textContent = "CVision AI - Resume Analysis Report";

    const content = reportDocument.importNode(results, true);

    reportDocument.body.append(heading, content);

    reportWindow.focus();
    reportWindow.print();
}

// Load previous resume analysis history
async function loadHistory() {
    const container = document.getElementById("historyContainer");

    try {
        const response = await fetch("https://cvision-ai-backend-eb14.onrender.com/api/history");
        const data = await response.json();

        if (!data.success || data.history.length === 0) {
            container.innerText = "No analysis history found.";
            return;
        }

        container.innerHTML = data.history.map(item => `
            <div class="history-card">
                <h3>${item.filename}</h3>
                <p><strong>ATS Score:</strong> ${item.score}%</p>
                <p><strong>Date:</strong> ${new Date(item.created_at).toLocaleString()}</p>
            </div>
        `).join("");

    } catch (error) {
        console.error("History Error:", error);
        container.innerText = "Unable to load history.";
    }
}

// Load history when page opens
loadHistory();