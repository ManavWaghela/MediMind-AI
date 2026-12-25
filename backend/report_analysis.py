
import json
import re
import ollama


MODEL = "llama3.2:3b"


# ---------------------------------------------------------
# NUMBER EXTRACTION
# ---------------------------------------------------------

def extract_number(text):
    """Extract the first numeric value from text."""

    if text is None:
        return None

    match = re.search(
        r"-?\d+(?:,\d{3})*(?:\.\d+)?",
        str(text)
    )

    if not match:
        return None

    return float(match.group().replace(",", ""))


# ---------------------------------------------------------
# REFERENCE RANGE EXTRACTION
# ---------------------------------------------------------

def find_reference_range(report_text, test_name, actual_value=None):
    """
    Find a reference range near a test name in the original report.

    Supports:
    - 70-99 mg/dL
    - 70–99 mg/dL
    - below 5.7%
    - less than 200 mg/dL
    - above 10
    - greater than 10

    Only returns ranges explicitly found in the report.
    """

    if not report_text or not test_name:
        return "Not mentioned"

    range_pattern = re.compile(
        r"(?<![\w.])"
        r"(?:"
        r"(?:below|less\s+than|under|<)\s*"
        r"\d+(?:,\d{3})*(?:\.\d+)?"
        r"|"
        r"(?:above|greater\s+than|over|>)\s*"
        r"\d+(?:,\d{3})*(?:\.\d+)?"
        r"|"
        r"\d+(?:,\d{3})*(?:\.\d+)?"
        r"\s*(?:-|–|—|\bto\b)\s*"
        r"\d+(?:,\d{3})*(?:\.\d+)?"
        r")"
        r"(?:\s*(?:mg/dL|mmol/L|g/dL|mg/L|"
        r"mmol/mol|mIU/L|IU/L|U/L|%|"
        r"ng/mL|pg/mL|fL|uL|μL|µL))?",
        re.IGNORECASE
    )

    lines = [
        line.strip()
        for line in report_text.splitlines()
        if line.strip()
    ]

    normalized_name = re.sub(
        r"[^a-z0-9]+",
        "",
        test_name.lower()
    )

    matching_indexes = []

    for index, line in enumerate(lines):
        normalized_line = re.sub(
            r"[^a-z0-9]+",
            "",
            line.lower()
        )

        if normalized_name and normalized_name in normalized_line:
            matching_indexes.append(index)

    if not matching_indexes:
        return "Not mentioned"

    candidates = []

    for index in matching_indexes:

        # Check the test's own line and nearby lines.
        start = max(0, index - 1)
        end = min(len(lines), index + 3)

        for line_index in range(start, end):
            line = lines[line_index]

            matches = list(range_pattern.finditer(line))

            for match in matches:
                candidate = match.group(0).strip()

                # Prefer lines explicitly labelled as reference ranges.
                label_priority = bool(
                    re.search(
                        r"reference|normal\s+range|"
                        r"expected\s+range|biological\s+reference",
                        line,
                        re.IGNORECASE
                    )
                )

                # Prefer ranges appearing after the actual measured value.
                after_value = False

                if actual_value:
                    value_match = re.search(
                        re.escape(str(actual_value).strip()),
                        line,
                        re.IGNORECASE
                    )

                    if value_match and match.start() >= value_match.end():
                        after_value = True

                distance = abs(line_index - index)

                score = (
                    (100 if label_priority else 0)
                    + (30 if line_index == index else 0)
                    + (15 if after_value else 0)
                    - distance * 5
                )

                candidates.append((score, candidate))

    if not candidates:
        return "Not mentioned"

    candidates.sort(key=lambda item: item[0], reverse=True)

    return candidates[0][1]


# ---------------------------------------------------------
# STATUS CALCULATION
# ---------------------------------------------------------

def calculate_status(actual_value, reference_range):
    """
    Compare an actual numeric result with a supported range.
    """

    if not actual_value or not reference_range:
        return "Not determined"

    if str(actual_value).strip().lower() == "not mentioned":
        return "Not determined"

    if str(reference_range).strip().lower() == "not mentioned":
        return "Not determined"

    value = extract_number(actual_value)

    if value is None:
        return "Not determined"

    reference = str(reference_range).strip().lower()

    # Below / less than / under.
    match = re.search(
        r"(?:below|less than|under|<)\s*"
        r"(-?\d+(?:\.\d+)?)",
        reference
    )

    if match:
        upper = float(match.group(1))
        return "Above range" if value >= upper else "Within range"

    # Above / greater than / over.
    match = re.search(
        r"(?:above|greater than|over|>)\s*"
        r"(-?\d+(?:\.\d+)?)",
        reference
    )

    if match:
        lower = float(match.group(1))
        return "Below range" if value <= lower else "Within range"

    # Numeric ranges.
    match = re.search(
        r"(-?\d+(?:\.\d+)?)\s*[-–—]\s*"
        r"(-?\d+(?:\.\d+)?)",
        reference
    )

    if match:
        lower = float(match.group(1))
        upper = float(match.group(2))

        if lower > upper:
            return "Not determined"

        if value < lower:
            return "Below range"

        if value > upper:
            return "Above range"

        return "Within range"

    return "Not determined"


# ---------------------------------------------------------
# REPORT OVERVIEW
# ---------------------------------------------------------

def generate_report_overview(results):

    if not results:
        return (
            "The report was processed, but no structured test "
            "results were extracted."
        )

    total = len(results)

    above = sum(
        1 for item in results
        if item["status"] == "Above range"
    )

    below = sum(
        1 for item in results
        if item["status"] == "Below range"
    )

    within = sum(
        1 for item in results
        if item["status"] == "Within range"
    )

    undetermined = total - above - below - within

    parts = [
        f"{total} test results extracted from the uploaded report."
    ]

    if above:
        parts.append(f"{above} result(s) above the stated reference range.")

    if below:
        parts.append(f"{below} result(s) below the stated reference range.")

    if within:
        parts.append(f"{within} result(s) within the stated reference range.")

    if undetermined:
        parts.append(
            f"{undetermined} result(s) could not be classified "
            "because a supported reference range was unavailable."
        )

    return " ".join(parts)


# ---------------------------------------------------------
# MEDICAL REPORT ANALYSIS
# ---------------------------------------------------------

def analyze_medical_report(report_text: str):

    if not report_text or not report_text.strip():
        raise ValueError("Medical report text is empty.")

    prompt = f"""
You are an experimental medical report extraction assistant.

Extract all explicitly mentioned laboratory test results.

Return ONLY valid JSON with this structure:

{{
  "results": [
    {{
      "test_name": "Test name",
      "actual_value": "Exact measured value only",
      "unit": "Unit",
      "reference_range": "Exact reference range from report",
      "explanation": "Simple educational explanation",
      "source_page": "Page number"
    }}
  ],
  "missing_information": [],
  "important_notes": []
}}

STRICT EXTRACTION RULES:

1. Read the entire report carefully.
2. Extract every explicitly mentioned laboratory test.
3. Preserve exact measured values and units.
4. Extract reference ranges separately from actual values.
5. Look for reference ranges in the same row, nearby columns,
   table headings and surrounding lines.
6. A reference range may appear in a separate column.
7. Do not confuse actual values with reference ranges.
8. Never invent missing values or reference ranges.
9. If a value is absent, write "Not mentioned".
10. Do not calculate or classify result statuses.
11. Do not diagnose diseases.
12. Do not prescribe medication.
13. Preserve page numbers where available.

IMPORTANT:
A measured value such as 108 mg/dL is not a reference range.
A reference range such as 70-99 mg/dL must be extracted separately.

MEDICAL REPORT:

{report_text[:15000]}
"""

    try:

        response = ollama.chat(
            model=MODEL,
            format="json",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You accurately extract structured medical "
                        "report information. Preserve exact values "
                        "and reference ranges. Never invent data. "
                        "Return valid JSON only."
                    )
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ]
        )

        raw_response = response["message"]["content"]

        data = json.loads(raw_response)

        if not isinstance(data, dict):
            raise ValueError("AI returned an invalid JSON structure.")

        results = data.get("results", [])

        if not isinstance(results, list):
            raise ValueError("Invalid results format.")

        normalized_results = []

        for item in results:

            if not isinstance(item, dict):
                continue

            test_name = str(
                item.get("test_name", "Not mentioned")
            ).strip()

            actual_value = str(
                item.get("actual_value", "Not mentioned")
            ).strip()

            unit = str(
                item.get("unit", "Not mentioned")
            ).strip()

            ai_reference = str(
                item.get("reference_range", "Not mentioned")
            ).strip()

            # Search the original report for the reference range.
            extracted_reference = find_reference_range(
                report_text,
                test_name,
                actual_value
            )

            # Prefer an explicitly located range in the original text.
            if extracted_reference != "Not mentioned":
                reference_range = extracted_reference
            else:
                reference_range = ai_reference

            # Calculate status in Python only.
            status = calculate_status(
                actual_value,
                reference_range
            )

            normalized_results.append({
                "test_name": test_name,
                "actual_value": actual_value,
                "unit": unit,
                "reference_range": reference_range,
                "status": status,
                "explanation": str(
                    item.get("explanation", "")
                ),
                "source_page": str(
                    item.get("source_page", "Not mentioned")
                )
            })

        # Generate overview from the final extracted results.
        overview = generate_report_overview(normalized_results)

        return {
            "report_overview": overview,
            "results": normalized_results,
            "missing_information": data.get(
                "missing_information", []
            ),
            "important_notes": data.get(
                "important_notes", []
            ),
            "total_results": len(normalized_results),
            "model": MODEL
        }

    except json.JSONDecodeError:
        raise ValueError(
            "AI could not return valid structured JSON."
        )

    except Exception as error:
        raise RuntimeError(
            f"Medical report analysis failed: {str(error)}"
        )
