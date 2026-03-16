// ===== Utilities =====
function mulberry32(seed) {
    let t = seed >>> 0;
    return function() {
      t += 0x6D2B79F5;
      let r = Math.imul(t ^ t >>> 15, 1 | t);
      r ^= r + Math.imul(r ^ r >>> 7, 61 | r);
      return ((r ^ r >>> 14) >>> 0) / 4294967296;
    };
  }
  
  // ===== Algorithm Validation & Performance =====
  function validateAssignmentAlgorithm() {
    const issues = [];
    if (students.length === 0) { issues.push("No students loaded"); return issues; }
    if (Object.keys(trips).length === 0) { issues.push("No trips detected"); return issues; }
  
    const totalCapacity = Object.values(trips).reduce((sum, t) => sum + t.capacity, 0);
    if (totalCapacity < students.length) {
      issues.push(`Insufficient capacity: ${totalCapacity} seats for ${students.length} students`);
    }
    const studentsWithoutPrefs = students.filter(s => s.prefs.length === 0);
    if (studentsWithoutPrefs.length > 0) issues.push(`${studentsWithoutPrefs.length} students have no preferences`);
    const zeroCapacityTrips = Object.entries(trips).filter(([_, t]) => t.capacity === 0);
    if (zeroCapacityTrips.length > 0) issues.push(`${zeroCapacityTrips.length} trips have zero capacity`);
    return issues;
  }
  
  function getAlgorithmPerformanceMetrics() {
    const totalStudents = students.length;
    const totalTrips = Object.keys(trips).length;
    const totalCapacity = Object.values(trips).reduce((sum, t) => sum + t.capacity, 0);
    const placedCount = placed.length;
    const unplacedCount = unplaced.length;
  
    const prefSatisfaction = {};
    placed.forEach(p => { prefSatisfaction[p.AssignedPrefIndex] = (prefSatisfaction[p.AssignedPrefIndex] || 0) + 1; });
  
    const totalSatisfaction = placed.reduce((sum, p) => sum + (13 - p.AssignedPrefIndex), 0);
    const avgSatisfaction = placedCount > 0 ? (totalSatisfaction / placedCount).toFixed(2) : 0;
  
    const gradeDistribution = {};
    placed.forEach(p => { gradeDistribution[p.Grade] = (gradeDistribution[p.Grade] || 0) + 1; });
  
    return {
      totalStudents, totalTrips, totalCapacity, placedCount, unplacedCount,
      placementRate: totalStudents > 0 ? ((placedCount / totalStudents) * 100).toFixed(1) + '%' : '0%',
      capacityUtilization: totalCapacity > 0 ? ((placedCount / totalCapacity) * 100).toFixed(1) + '%' : '0%',
      avgSatisfaction, prefSatisfaction, gradeDistribution
    };
  }
  
  function strSeedToInt(str) {
    if (!str) return Math.floor(Math.random() * 1e9);
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
    }
    return h >>> 0;
  }
  function shuffleInPlace(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }
  function downloadCSV(filename, rows) {
    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
  const $ = sel => document.querySelector(sel);
  
  // ===== State =====
  let students = [];   // [{ id, name, grade, prefs: [] }]
  let trips = {};      // { tripName: { capacity, assigned: [] } }
  let placed = [];     // [{Id, Name, Grade, AssignedTrip, AssignedPrefIndex}]
  let unplaced = [];   // [student]

  // ===== Manual Move Modal State =====
  let moveCtx = {
    studentId: null,
    fromTrip: null,
  };
  
  // separation rules
  // Array of arrays: each rule is [id1, id2, ...] meaning none of these can share a trip
  let separationRules = [];
  // quick lookup: Map<id, Set<incompatibleId>>
  let incompatibleById = new Map();
  
  // wizard gating
  let csvLoaded = false;
  let settingsConfirmed = false;
  
  // ===== Parsing =====
  const FIRST_NAME_COL = "First Name";
  const LAST_NAME_COL = "Last Name";
  const GRADE_COL = "Grade Level";
  const GENDER_COL = "Gender identity?";
  const PARTICIPATION_FACTORS_COL = "Are there factors that will impact your ability to participate in any of the above trips (if N/A, leave blank)?";
  const STUDENT_LEADERSHIP_COL = "Not a required question: Some trip leaders MAY have opportunities for student leadership in planning/organization. If so, is that something you would be interested in? Note: if this happens, your trip leader will reach out to you directly.";
  
  function parseStudentsCsv(rows) {
    const result = [];
    let foundPrefCols = [];
    let tripNames = []; // Store the actual trip names extracted from headers
    
    // Look for preference columns and extract trip names from headers
    const headers = Object.keys(rows[0] || {});
    const prefHeaders = headers.filter(h => h.includes("What are your trip preferences?"));
    
    if (prefHeaders.length === 0) {
      throw new Error("No preference columns found. Expected headers containing 'What are your trip preferences?' with trip names in brackets.");
    }
    
    // Extract trip names from each preference column header
    for (const header of prefHeaders) {
      // Look for text in brackets [Trip Name]
      const bracketMatch = header.match(/\[([^\]]+)\]/);
      if (bracketMatch) {
        const tripName = bracketMatch[1].trim();
        tripNames.push(tripName);
        foundPrefCols.push(header);
      }
    }
    
    if (foundPrefCols.length === 0) {
      throw new Error("No trip names found in brackets. Expected format: 'What are your trip preferences? [Trip Name]'");
    }

    // Helper function to convert preference text to number
    function preferenceTextToNumber(text) {
      const lower = text.toLowerCase();
      if (lower.includes('first')) return 1;
      if (lower.includes('second')) return 2;
      if (lower.includes('third')) return 3;
      if (lower.includes('fourth')) return 4;
      if (lower.includes('fifth')) return 5;
      if (lower.includes('sixth')) return 6;
      if (lower.includes('seventh')) return 7;
      if (lower.includes('eighth')) return 8;
      if (lower.includes('ninth')) return 9;
      if (lower.includes('tenth')) return 10;
      return 999; // fallback for unrecognized text
    }

    let idx = 0;
    for (const row of rows) {
      const firstName = String(row[FIRST_NAME_COL] || "").trim();
      const lastName = String(row[LAST_NAME_COL] || "").trim();
      const name = `${firstName} ${lastName}`.trim();
      const grade = String(row[GRADE_COL] || "").trim();
      const genderRaw = String(row[GENDER_COL] || "").trim();
      const gender = normalizeGender(genderRaw);
      const participationFactors = String(row[PARTICIPATION_FACTORS_COL] || "").trim();
      const studentLeadership = String(row[STUDENT_LEADERSHIP_COL] || "").trim();
      if (!name || name === "") continue;
      
      const prefs = [];
      const selectedTrips = [];
      
      // First pass: collect all selected trips with their preference values
      for (let i = 0; i < foundPrefCols.length; i++) {
        const header = foundPrefCols[i];
        const tripName = tripNames[i];
        const value = String(row[header] ?? "").trim();
        
        // Check if this student selected this trip (any non-empty value means they want it)
        if (value && value.toLowerCase() !== 'n/a' && value.toLowerCase() !== 'no' && value.toLowerCase() !== 'false') {
          selectedTrips.push({ tripName, value, originalIndex: i });
        }
      }
      
      // Sort selected trips by preference value (First choice, Second choice, etc.)
      selectedTrips.sort((a, b) => {
        const aNum = preferenceTextToNumber(a.value);
        const bNum = preferenceTextToNumber(b.value);
        return aNum - bNum;
      });
      
      // Add trips to preferences in sorted order
      selectedTrips.forEach(trip => {
        prefs.push(trip.tripName);
      });
      
      result.push({ id: idx++, name, grade, gender, genderRaw, participationFactors, studentLeadership, prefs });
    }
    return result;
  }
  
  function buildTripsFromPreferences(studentsArr) {
    const map = {};
    for (const s of studentsArr) for (const p of s.prefs) if (!map[p]) map[p] = { capacity: 0, assigned: [] };
    return map;
  }
  
  // ===== Separation logic helpers =====
  function rebuildIncompatibilityIndex() {
    incompatibleById = new Map();
    for (const rule of separationRules) {
      for (let i = 0; i < rule.length; i++) {
        for (let j = i + 1; j < rule.length; j++) {
          const a = rule[i], b = rule[j];
          if (!incompatibleById.has(a)) incompatibleById.set(a, new Set());
          if (!incompatibleById.has(b)) incompatibleById.set(b, new Set());
          incompatibleById.get(a).add(b);
          incompatibleById.get(b).add(a);
        }
      }
    }
  }
  
  function tripHasConflictFor(studentId, trip) {
    // If no incompatibilities for this student, it's fine
    const badSet = incompatibleById.get(studentId);
    if (!badSet || badSet.size === 0) return false;
    // Check all assignees in this trip
    for (const assigned of trip.assigned) {
      if (badSet.has(assigned.id)) return true;
    }
    return false;
  }
  
  // ===== Simple, Reliable Placement Algorithm (with separation rules and preference-based tiebreaking) =====
  function assignStudentsRoundRobin() {
    const startTime = performance.now();
    placed = [];
    unplaced = [];
  
    for (const t of Object.values(trips)) t.assigned = [];
    rebuildIncompatibilityIndex();
  
    const seedStr = (document.querySelector('#seedInput')?.value || "");
    const seedInt = strSeedToInt(seedStr);
    const rng = mulberry32(seedInt);
  
    const totalStudentsForTargets = students.length;
    const genderCountsGlobal = new Map();
    for (const s of students) {
      const g = normalizeGender(s.gender);
      genderCountsGlobal.set(g, (genderCountsGlobal.get(g) || 0) + 1);
    }
    const globalGenderTargets = {};
    for (const [g, count] of genderCountsGlobal.entries()) {
      globalGenderTargets[g] = totalStudentsForTargets > 0 ? (count / totalStudentsForTargets) : 0;
    }
  
    const mixDeviation = (countsObj, total, targets) => {
      let sum = 0;
      const keys = Object.keys(targets);
      for (const g of keys) {
        const actual = (countsObj[g] || 0) / Math.max(1, total);
        sum += Math.abs(actual - targets[g]);
      }
      return sum;
    };
  
    const scoreCandidateForTrip = (student, trip) => {
      const g = normalizeGender(student.gender);
      const counts = {};
      for (const st of trip.assigned) {
        const gg = normalizeGender(st.gender);
        counts[gg] = (counts[gg] || 0) + 1;
      }
      const totalNow = trip.assigned.length;
      const countsAfter = { ...counts, [g]: (counts[g] || 0) + 1 };
      const devAfter = mixDeviation(countsAfter, totalNow + 1, globalGenderTargets);
      return devAfter;
    };
  
    const getCapacityScore = (trip) => {
      if (trip.capacity === 0) return 1;
      return trip.assigned.length / trip.capacity;
    };
  
    const tieBreakStudentTrip = (student, tripName) => {
      const h = strSeedToInt(String(seedInt) + '|' + String(student.id) + '|' + String(tripName));
      return mulberry32(h)();
    };
  
    const EPSILON = 1e-4;
    const isAlreadyPlaced = (id) => placed.some(p => p.Id === id);
  
    let placementsMade = true;
    let roundNumber = 0;
    
    while (placementsMade) {
      placementsMade = false;
      roundNumber++;
      
      // Randomize trip order each round to eliminate alphabetical bias
      const tripEntries = Object.entries(trips);
      shuffleInPlace(tripEntries, rng);
      
      for (const [tripName, trip] of tripEntries) {
        if (trip.assigned.length >= trip.capacity) continue;
        
        let bestCandidate = null;
        let bestPrefLevel = Infinity;
        let bestGenderScore = Infinity;
        let bestTiebreaker = Infinity;
        
        for (const s of students) {
          if (isAlreadyPlaced(s.id)) continue;
          
          const prefIdx = s.prefs.indexOf(tripName);
          if (prefIdx === -1) continue;
          
          if (tripHasConflictFor(s.id, trip)) continue;
          
          const genderScore = scoreCandidateForTrip(s, trip);
          const tiebreaker = tieBreakStudentTrip(s, tripName);
          
          let isBetter = false;
          
          if (prefIdx < bestPrefLevel) {
            isBetter = true;
          } else if (prefIdx === bestPrefLevel) {
            const genderDiff = Math.abs(genderScore - bestGenderScore);
            
            if (genderDiff > EPSILON) {
              isBetter = (genderScore < bestGenderScore);
            } else {
              // Capacity balancing as tertiary criterion
              const currentCapScore = getCapacityScore(trip);
              const bestTripCapScore = bestCandidate ? 
                getCapacityScore(trips[bestCandidate.prefs[bestPrefLevel]]) : 1;
              
              if (Math.abs(currentCapScore - bestTripCapScore) > 0.05) {
                isBetter = (currentCapScore < bestTripCapScore);
              } else {
                isBetter = (tiebreaker < bestTiebreaker);
              }
            }
          }
          
          if (isBetter) {
            bestCandidate = s;
            bestPrefLevel = prefIdx;
            bestGenderScore = genderScore;
            bestTiebreaker = tiebreaker;
          }
        }
        
        if (bestCandidate) {
          trip.assigned.push(bestCandidate);
          placed.push({
            Id: bestCandidate.id,
            Name: bestCandidate.name,
            Grade: bestCandidate.grade,
            AssignedTrip: tripName,
            AssignedPrefIndex: bestPrefLevel + 1
          });
          placementsMade = true;
        }
      }
      
      if (roundNumber > students.length * 2) {
        console.error("Round-robin exceeded safety limit, breaking");
        break;
      }
    }
  
    console.log(`Round-robin completed in ${roundNumber} rounds`);
  
    const remaining = students.filter(s => !isAlreadyPlaced(s.id));
    
    for (const s of remaining) {
      const options = Object.entries(trips)
        .filter(([_, t]) => t.assigned.length < t.capacity && !tripHasConflictFor(s.id, t));
      
      if (options.length === 0) {
        unplaced.push(s);
        continue;
      }
      
      options.sort((a, b) => {
        const sa = scoreCandidateForTrip(s, a[1]);
        const sb = scoreCandidateForTrip(s, b[1]);
        const d = sa - sb;
        if (Math.abs(d) > EPSILON) return d;
        return tieBreakStudentTrip(s, a[0]) - tieBreakStudentTrip(s, b[0]);
      });
      
      const [bestTripName, bestTrip] = options[0];
      bestTrip.assigned.push(s);
      placed.push({
        Id: s.id,
        Name: s.name,
        Grade: s.grade,
        AssignedTrip: bestTripName,
        AssignedPrefIndex: null
      });
    }
  
    unplaced = students.filter(s => !placed.some(p => p.Id === s.id));
  
    const endTime = performance.now();
    console.log(`Assignment completed in ${(endTime - startTime).toFixed(2)}ms`);
    
    return { totalStudents: students.length, placed: placed.length, unplaced: unplaced.length };
  }

  // ===== Capacity Editor =====
  function renderCapacityEditor() {
    const container = $("#capEditor");
    const tripEntries = Object.entries(trips).sort((a, b) => a[0].localeCompare(b[0]));
  
    container.innerHTML = "";
    if (tripEntries.length === 0) {
      container.innerHTML = `<p class="hint">No trips detected from preferences yet.</p>`;
      return;
    }
  
    for (const [name, t] of tripEntries) {
      const row = document.createElement("div");
      row.className = "cap-row";
      row.innerHTML = `
        <div class="cap-trip">${name}</div>
        <input class="input compact cap-input" type="number" min="0" value="${t.capacity}" data-trip="${encodeURIComponent(name)}" />
      `;
      container.appendChild(row);
    }
  
    container.querySelectorAll(".cap-input").forEach(input => {
      input.addEventListener("input", (e) => {
        const tripName = decodeURIComponent(e.target.dataset.trip);
        const val = parseInt(e.target.value, 10);
        trips[tripName].capacity = Number.isFinite(val) && val >= 0 ? val : 0;
        
        // Update the next button state
        updateNextButtonState();
      });
    });
  }
  
  $("#setAllBtn").addEventListener("click", () => {
    const n = parseInt($("#setAllValue").value, 10);
    const val = Number.isFinite(n) && n >= 0 ? n : 0;
    for (const t of Object.values(trips)) t.capacity = val;
    renderCapacityEditor();
    updateNextButtonState();
  });

  // Function to update the next button state based on capacity settings
  function updateNextButtonState() {
    const tripEntries = Object.entries(trips);
    const tripsWithoutCapacity = tripEntries.filter(([name, trip]) => trip.capacity === 0);
    const nextButton = $("#toStep2");
    
    if (tripsWithoutCapacity.length > 0) {
      nextButton.disabled = true;
      nextButton.textContent = `Next: Generate (${tripsWithoutCapacity.length} trips need capacity)`;
    } else {
      nextButton.disabled = false;
      nextButton.textContent = "Next: Generate";
    }
  }

  // Control Download Results availability based on unplaced students
  function updateDownloadButtonState() {
    const btn = document.querySelector('#downloadBtn');
    if (!btn) return;
    const hasUnplaced = Array.isArray(unplaced) && unplaced.length > 0;
    btn.disabled = hasUnplaced;
    btn.title = hasUnplaced ? `${unplaced.length} unplaced student(s) remain. Place all students before downloading.` : '';
  }
  
  // ===== Gender counting helper =====
  function countGendersInTrip(assignedStudents) {
    const genderCounts = {};
    assignedStudents.forEach(student => {
      const normalizedGender = normalizeGender(student.gender);
      genderCounts[normalizedGender] = (genderCounts[normalizedGender] || 0) + 1;
    });
    
    // Format as "10F / 8M" style
    const genderEntries = Object.entries(genderCounts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([gender, count]) => `${count}${gender.charAt(0).toUpperCase()}`);
    
    return genderEntries.length > 0 ? genderEntries.join(' / ') : 'No data';
  }

  function normalizeGender(gender) {
    if (!gender || gender.trim() === '') return 'Unknown';
    
    const normalized = gender.trim().toLowerCase();
    
    // Extract main gender from formats like "Female (she/her)"
    const mainGender = normalized.split('(')[0].trim();
    
    // Check for pronouns in the text
    const hasSheHer = normalized.includes('she/her') || normalized.includes('she her');
    const hasHeHim = normalized.includes('he/him') || normalized.includes('he him');
    const hasTheyThem = normalized.includes('they/them') || normalized.includes('they them');
    
    // Pronoun-based identification
    if (hasSheHer) return 'Female';
    if (hasHeHim) return 'Male';
    if (hasTheyThem) return 'Non-binary';
    
    // Common gender variations (word-based)
    if (mainGender === 'male' || mainGender === 'm' || mainGender === 'man') return 'Male';
    if (mainGender === 'female' || mainGender === 'f' || mainGender === 'woman') return 'Female';
    if (mainGender === 'non-binary' || mainGender === 'nonbinary' || mainGender === 'nb' || mainGender === 'n') return 'Non-binary';
    if (mainGender === 'genderfluid' || mainGender === 'gf') return 'Genderfluid';
    if (mainGender === 'agender' || mainGender === 'ag') return 'Agender';
    if (mainGender === 'transgender' || mainGender === 'trans') return 'Transgender';
    if (normalized === 'n/a' || normalized === 'na' || normalized === 'none' || normalized === 'prefer not to say') return 'Unknown';
    
    // If no match, capitalize first letter of each word
    return gender.trim().split(' ').map(word => 
      word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    ).join(' ');
  }

  // ===== Rendering =====
  function renderCsvPreview() {
    const preview = $("#csvPreview");
    const studentCount = $("#studentCount");
    const tripCount = $("#tripCount");
    const tripListContent = $("#tripListContent");

    if (students.length === 0 || Object.keys(trips).length === 0) {
      preview.style.display = "none";
      return;
    }

    // Update metrics
    studentCount.textContent = students.length;
    tripCount.textContent = Object.keys(trips).length;

    // Update expandable menu with trip names
    const tripNames = Object.keys(trips).sort();
    if (tripNames.length > 0) {
      tripListContent.innerHTML = tripNames.map(tripName => 
        `<div class="trip-item">${tripName}</div>`
      ).join("");
    } else {
      tripListContent.innerHTML = '<div class="trip-item">No trips detected</div>';
    }

    // Show preview
    preview.style.display = "block";
    
    // Setup trip list modal functionality
    setupTripListModal();
  }

  // ===== Trip List Modal Functionality =====
  function setupTripListModal() {
    const trigger = $("#tripCount");
    const modal = $("#tripListModalOverlay");
    const closeBtn = $("#tripListModalClose");

    if (!trigger || !modal) return;

    // Open modal on click
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      modal.hidden = false;
    });

    // Close modal on close button click
    if (closeBtn) {
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        modal.hidden = true;
      });
    }

    // Close modal on escape key
    trigger.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        trigger.click();
      }
    });

    // Close modal when clicking outside
    modal.addEventListener("click", (e) => {
      if (e.target.id === "tripListModalOverlay") {
        modal.hidden = true;
      }
    });
  }

  function renderSummary() {
    const total = students.length;
    const filled = placed.length;
    const remainingCap = Object.values(trips).reduce((sum, t) => sum + Math.max(0, t.capacity - t.assigned.length), 0);
  
    const byPref = {};
    for (const p of placed) {
      if (Number.isFinite(p.AssignedPrefIndex)) {
        byPref[p.AssignedPrefIndex] = (byPref[p.AssignedPrefIndex] || 0) + 1;
      }
    }
  
    const parts = [];
    parts.push(`<span class="tag">${filled}/${total} placed</span>`);
    parts.push(`<span class="tag">${unplaced.length} unplaced</span>`);
    parts.push(`<span class="tag">${remainingCap} seats left</span>`);
    parts.push(`<span class="tag">Rules: ${separationRules.length}</span>`);
  
    const prefBreakdown = Object.keys(byPref)
      .sort((a,b)=>a-b)
      .map(k => `Pref ${k}: ${byPref[k]}`)
      .join(" • ");
    if (prefBreakdown) parts.push(`<div class="hint" style="margin-top:10px;">By preference → ${prefBreakdown}</div>`);
  
    const zeroCaps = Object.entries(trips).filter(([_, t]) => (t.capacity || 0) === 0).length;
    if (zeroCaps > 0) parts.push(`<div class="hint" style="color:#9b5c00;margin-top:8px;">⚠️ ${zeroCaps} trip(s) have capacity 0.</div>`);
  
    $("#summary").innerHTML = parts.join(" ");
  }
  
  function renderRosters() {
    const container = $("#rosters");
    container.innerHTML = "";
  
    // Sort trips alphabetically by name
    const tripEntries = Object.entries(trips).sort((a, b) => a[0].localeCompare(b[0]));
  
    for (const [name, t] of tripEntries) {
      const assignedStudents = t.assigned
        .slice()
        .sort((a, b) => String(a.grade).localeCompare(String(b.grade)) || a.name.localeCompare(b.name));
  
      const studentRows = assignedStudents.map(s => {
        const placement = placed.find(p => p.Id === s.id && p.AssignedTrip === name);
        const prefIndex = placement ? placement.AssignedPrefIndex : null;
        const prefLabel = (prefIndex && Number.isFinite(prefIndex)) ? `Pref ${prefIndex}` : 'Manual';
        const normGender = normalizeGender(s.gender);
        const genderShort = normGender === 'Unknown' ? '?' : normGender.charAt(0).toUpperCase();
        const genderTooltipRaw = (s.genderRaw && s.genderRaw.trim() !== '') ? s.genderRaw : (s.gender || 'Unknown');
        const genderTitle = String(genderTooltipRaw)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
        const hasFactors = s.participationFactors && s.participationFactors.length > 0;
        const hasLeadershipInterest = s.studentLeadership && s.studentLeadership.length > 0;
        return `
          <div class="student-row" data-student-id="${s.id}" data-grade="${s.grade}" data-name="${s.name.toLowerCase()}" draggable="true">
            <span class="student-name">
              <span class="student-name-text clickable" role="button" tabindex="0" data-student-id="${s.id}">${s.name}</span>
              <span class="gender-badge" data-gender="${encodeURIComponent(genderTooltipRaw)}" aria-label="Gender: ${genderTitle}">${genderShort}</span>
              ${hasFactors ? `<span class="comment-icon" title="Student has participation factors" data-student-id="${s.id}" data-factors="${encodeURIComponent(s.participationFactors)}">💬</span>` : ''}
              ${hasLeadershipInterest ? `<span class="leadership-icon" title="Student interested in leadership opportunities" data-student-id="${s.id}" data-leadership="${encodeURIComponent(s.studentLeadership)}">✋</span>` : ''}
            </span>
            <div class="preference-indicator">${prefLabel}</div>
          </div>
        `;
      }).join("");
  
      let capacityClass = "capacity-empty";
      if (t.assigned.length > 0) {
        if (t.assigned.length >= t.capacity) capacityClass = "capacity-full";
        else if (t.assigned.length >= t.capacity * 0.8) capacityClass = "capacity-warning";
        else capacityClass = "capacity-good";
      }
  
      const genderCounts = countGendersInTrip(assignedStudents);
      const html = `
        <div class="roster-item" data-trip-name="${name.toLowerCase()}" data-assigned="${t.assigned.length}" data-trip-display-name="${name}">
          <div class="roster-header" data-drop-target="true" onclick="(function(h){const c=h.parentElement.querySelector('.roster-content');const a=h.querySelector('.arrow');const open=c.style.display!=='block';c.style.display=open?'block':'none';if(a) a.textContent=open?'▼':'▶';})(this)">
            <div class="roster-title">${name}</div>
            <div class="roster-stats">
              <span class="gender-counts">${genderCounts}</span>
              <span class="capacity-indicator ${capacityClass}">${t.assigned.length}/${t.capacity}</span>
              <span class="arrow">▶</span>
            </div>
          </div>
          <div class="roster-content" style="display: none" data-drop-target="true">
            ${studentRows || `<div class=\"student-row\"><em>No students assigned</em></div>`}
          </div>
        </div>
      `;
      container.insertAdjacentHTML("beforeend", html);
    }
  }
  
  function renderUnplaced() {
    const container = $("#unplaced");
    const section = $("#unplacedSection");
    
    if (unplaced.length === 0) {
      container.innerHTML = "";
      if (section) section.style.display = "none";
      return;
    }
    
    if (section) section.style.display = "block";
    
    const rows = unplaced
      .slice()
      .sort((a, b) => String(a.grade).localeCompare(String(b.grade)) || a.name.localeCompare(b.name))
      .map(s => {
        const normGender = normalizeGender(s.gender);
        const genderShort = normGender === 'Unknown' ? '?' : normGender.charAt(0).toUpperCase();
        const genderTooltipRaw = (s.genderRaw && s.genderRaw.trim() !== '') ? s.genderRaw : (s.gender || 'Unknown');
        const genderTitle = String(genderTooltipRaw)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
        const hasFactors = s.participationFactors && s.participationFactors.length > 0;
        const hasLeadershipInterest = s.studentLeadership && s.studentLeadership.length > 0;
        return `
          <div class="student-row" data-student-id="${s.id}" data-grade="${s.grade}" data-name="${s.name.toLowerCase()}" draggable="true">
            <span class="student-name">
              <span class="student-name-text clickable" role="button" tabindex="0" data-student-id="${s.id}">${s.name}</span>
              <span class="gender-badge" data-gender="${encodeURIComponent(genderTooltipRaw)}" aria-label="Gender: ${genderTitle}">${genderShort}</span>
              ${hasFactors ? `<span class="comment-icon" title="Student has participation factors" data-student-id="${s.id}" data-factors="${encodeURIComponent(s.participationFactors)}">💬</span>` : ''}
              ${hasLeadershipInterest ? `<span class="leadership-icon" title="Student interested in leadership opportunities" data-student-id="${s.id}" data-leadership="${encodeURIComponent(s.studentLeadership)}">✋</span>` : ''}
            </span>
            <div class="preference-indicator">Unplaced</div>
          </div>
        `;
      }).join("");

    container.innerHTML = `<div class="unplaced-list">${rows}</div>`;
  }

  // ===== Preference Matrix Analysis =====
  function generatePreferenceMatrixData() {
    const matrix = {};
    const allTrips = new Set();
    let maxPreferences = 0;
    
    // Collect all trips and find max preference depth
    students.forEach(student => {
      student.prefs.forEach((trip, index) => {
        allTrips.add(trip);
        maxPreferences = Math.max(maxPreferences, index + 1);
      });
    });
    
    // Initialize matrix structure
    Array.from(allTrips).forEach(trip => {
      matrix[trip] = {};
      for (let i = 1; i <= maxPreferences; i++) {
        matrix[trip][i] = 0;
      }
    });
    
    // Count preferences
    students.forEach(student => {
      student.prefs.forEach((trip, index) => {
        const preferenceLevel = index + 1;
        matrix[trip][preferenceLevel]++;
      });
    });
    
    // Calculate weighted average position score for each trip
    const tripScores = {};
    Array.from(allTrips).forEach(trip => {
      let totalWeightedScore = 0;
      let totalStudentsRanked = 0;
      
      // Calculate weighted score: 1st=7pts, 2nd=6pts, 3rd=5pts, etc.
      for (let i = 1; i <= maxPreferences; i++) {
        const count = matrix[trip][i] || 0;
        const weight = maxPreferences - i + 1; // Higher preference = higher weight
        totalWeightedScore += count * weight;
        totalStudentsRanked += count;
      }
      
      // Calculate average score (higher = more preferred)
      tripScores[trip] = totalStudentsRanked > 0 ? totalWeightedScore / totalStudentsRanked : 0;
    });
    
    // Sort trips by weighted average score (highest first)
    const sortedTrips = Array.from(allTrips).sort((a, b) => {
      // Primary sort: by weighted score (descending)
      const scoreDiff = tripScores[b] - tripScores[a];
      if (scoreDiff !== 0) return scoreDiff;
      
      // Secondary sort: by total students who ranked the trip (descending)
      const totalA = Object.values(matrix[a]).reduce((sum, count) => sum + count, 0);
      const totalB = Object.values(matrix[b]).reduce((sum, count) => sum + count, 0);
      return totalB - totalA;
    });
    
    return {
      matrix,
      trips: sortedTrips,
      maxPreferences,
      totalStudents: students.length,
      tripScores
    };
  }

  function renderPreferenceMatrix() {
    const container = $("#preferenceMatrix");
    if (students.length === 0) {
      container.innerHTML = `<p class="hint">No student data available.</p>`;
      return;
    }
    
    const { matrix, trips, maxPreferences, totalStudents, tripScores } = generatePreferenceMatrixData();
    
    if (trips.length === 0) {
      container.innerHTML = `<p class="hint">No trip preferences found.</p>`;
      return;
    }
    
    // Create header row with proper structure
    const headerCells = ['TRIP NAME', ...Array.from({length: maxPreferences}, (_, i) => {
      const num = i + 1;
      return `${num}${getOrdinalSuffix(num)}`.toUpperCase();
    })];
    
    const headerHTML = `<div class="matrix-header">
      <div class="matrix-cell matrix-header-cell matrix-trip-name">${headerCells[0]}</div>
      ${headerCells.slice(1).map(cell => `<div class="matrix-cell matrix-header-cell">${cell}</div>`).join('')}
    </div>`;
    
    // Create data rows
    const dataRows = trips.map(trip => {
      const score = tripScores[trip].toFixed(2);
      const totalRanked = Object.values(matrix[trip]).reduce((sum, count) => sum + count, 0);
      
      const tripNameCell = `<div class="matrix-cell matrix-trip-name" title="Weighted Score: ${score} (${totalRanked} students ranked this trip)">${trip}</div>`;
      
      const dataCells = [];
      for (let i = 1; i <= maxPreferences; i++) {
        const count = matrix[trip][i] || 0;
        const percentage = totalStudents > 0 ? ((count / totalStudents) * 100).toFixed(1) : 0;
        const intensity = Math.min(count / Math.max(...Object.values(matrix[trip])), 1);
        
        dataCells.push(`<div class="matrix-cell matrix-data-cell clickable-count" data-count="${count}" data-percentage="${percentage}" data-intensity="${intensity}" data-trip="${encodeURIComponent(trip)}" data-preference-level="${i}" title="${count} students (${percentage}%) chose this as their ${i}${getOrdinalSuffix(i)} preference - Click to see details">${count}</div>`);
      }
      
      return `<div class="matrix-row">${tripNameCell}${dataCells.join('')}</div>`;
    }).join('');
    
    container.innerHTML = `
      <div class="preference-matrix-container">
        ${headerHTML}
        ${dataRows}
      </div>
    `;
  
    const toggleBtn = document.querySelector('#togglePrefMatrix');
    if (toggleBtn && toggleBtn.getAttribute('aria-expanded') === 'true') {
      container.hidden = false;
    }
  }

  function getOrdinalSuffix(num) {
    const j = num % 10;
    const k = num % 100;
    if (j === 1 && k !== 11) return 'st';
    if (j === 2 && k !== 12) return 'nd';
    if (j === 3 && k !== 13) return 'rd';
    return 'th';
  }

  function renderPreferenceChart() {
    const container = $("#preferenceChart");
    if (students.length === 0) {
      container.innerHTML = `<p class="hint">No student data available.</p>`;
      return;
    }

    // Debug: Log some student data to understand the structure
    console.log("Sample student data:", students.slice(0, 3));
    console.log("All trips available:", Object.keys(trips));

    // Count first choice preferences
    const firstChoiceCounts = {};
    students.forEach(student => {
      if (student.prefs.length > 0) {
        const firstChoice = student.prefs[0];
        firstChoiceCounts[firstChoice] = (firstChoiceCounts[firstChoice] || 0) + 1;
        console.log(`Student ${student.name} first choice: ${firstChoice}`);
      }
    });

    console.log("First choice counts:", firstChoiceCounts);

    // Sort trips by first choice count (descending)
    const sortedTrips = Object.entries(firstChoiceCounts)
      .sort(([,a], [,b]) => b - a);

    if (sortedTrips.length === 0) {
      container.innerHTML = `<p class="hint">No first choice preferences found.</p>`;
      return;
    }

    const maxCount = Math.max(...sortedTrips.map(([,count]) => count));

    const chartHTML = sortedTrips.map(([tripName, count]) => {
      const percentage = maxCount > 0 ? (count / maxCount) * 100 : 0;
      console.log(`Trip: ${tripName}, Count: ${count}, Percentage: ${percentage}%`);
      return `
        <div class="preference-bar">
          <div class="preference-bar-container">
            <div class="preference-bar-fill" style="width: ${percentage}%"></div>
          </div>
          <div class="preference-bar-value clickable-trigger" data-trip-name="${tripName}" role="button" tabindex="0">${count}</div>
          <div class="preference-bar-label">${tripName}</div>
        </div>
      `;
    }).join("");

    container.innerHTML = `<div class="preference-chart">${chartHTML}</div>`;
    
    // Add click event listeners to the count numbers
    container.querySelectorAll('.preference-bar-value.clickable-trigger').forEach(element => {
      element.addEventListener('click', (e) => {
        const tripName = e.target.dataset.tripName;
        showFirstChoiceStudents(tripName);
      });
      
      element.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const tripName = e.target.dataset.tripName;
          showFirstChoiceStudents(tripName);
        }
      });
    });
  }

  function showFirstChoiceStudents(tripName) {
    // Find all students who chose this trip as their first choice
    const firstChoiceStudents = students.filter(student => 
      student.prefs.length > 0 && student.prefs[0] === tripName
    );
    
    // Sort by name
    firstChoiceStudents.sort((a, b) => a.name.localeCompare(b.name));
    
    // Update modal content
    $("#firstChoiceModalTrip").textContent = tripName;
    
    const studentListHTML = firstChoiceStudents.map(student => `
      <div class="student-list-item">
        <span>${student.name}</span>
        <span class="grade-badge grade-${student.grade}">Grade ${student.grade}</span>
      </div>
    `).join("");
    
    $("#firstChoiceStudentList").innerHTML = studentListHTML || '<div class="student-list-item">No students found</div>';
    
    // Show modal
    $("#firstChoiceModalOverlay").hidden = false;
  }

  function closeFirstChoiceModal() {
    $("#firstChoiceModalOverlay").hidden = true;
  }

  // ===== Preference Level Modal Functions =====
  function showPreferenceLevelStudents(tripName, preferenceLevel, count) {
    // Find all students who chose this trip at this specific preference level
    const matchingStudents = students.filter(student => 
      student.prefs.length >= preferenceLevel && student.prefs[preferenceLevel - 1] === tripName
    );
    
    // Sort by name
    matchingStudents.sort((a, b) => a.name.localeCompare(b.name));
    
    // Update modal content
    const ordinal = getOrdinalSuffix(preferenceLevel);
    $("#preferenceLevelModalTitle").textContent = `Students Who Chose "${tripName}" as Their ${preferenceLevel}${ordinal} Preference`;
    $("#preferenceLevelModalDetails").textContent = `${count} students chose this trip as their ${preferenceLevel}${ordinal} preference`;
    
    const studentListHTML = matchingStudents.map(student => `
      <div class="student-list-item">
        <span>${student.name}</span>
        <span class="grade-badge grade-${student.grade}">Grade ${student.grade}</span>
      </div>
    `).join("");
    
    $("#preferenceLevelStudentList").innerHTML = studentListHTML || '<div class="student-list-item">No students found</div>';
    
    // Show modal
    $("#preferenceLevelModalOverlay").hidden = false;
  }

  function closePreferenceLevelModal() {
    $("#preferenceLevelModalOverlay").hidden = true;
  }

  // ===== Participation Factors Modal Functions =====
  function showParticipationFactors(studentId, factors) {
    const student = students.find(s => s.id === studentId);
    const studentLabel = student ? `${student.name} (Grade ${student.grade})` : `ID ${studentId}`;
    
    // Update modal content
    $("#participationFactorsModalStudent").textContent = studentLabel;
    $("#participationFactorsText").textContent = factors || 'No participation factors provided.';
    
    // Show modal
    $("#participationFactorsModalOverlay").hidden = false;
  }

  function closeParticipationFactorsModal() {
    $("#participationFactorsModalOverlay").hidden = true;
  }

  // ===== Student Leadership Modal Functions =====
  function showStudentLeadership(studentId, leadership) {
    const student = students.find(s => s.id === studentId);
    const studentLabel = student ? `${student.name} (Grade ${student.grade})` : `ID ${studentId}`;
    
    // Update modal content
    $("#studentLeadershipModalStudent").textContent = studentLabel;
    $("#studentLeadershipText").textContent = leadership || 'No leadership interest provided.';
    
    // Show modal
    $("#studentLeadershipModalOverlay").hidden = false;
  }

  function closeStudentLeadershipModal() {
    $("#studentLeadershipModalOverlay").hidden = true;
  }
  
  // ===== Toast / Snackbar =====
  let toastTimer = null;
  function showToast(msg, durationMs = 2400) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove("show");
      toastTimer = null;
    }, durationMs);
  }

  // ===== Modal Helpers =====
  function openMoveModal(studentId, fromTripName) {
    // Only open if we're on step 2
    const currentStep = document.querySelector('.step[aria-selected="true"]');
    if (!currentStep || currentStep.dataset.step !== '2') {
      return;
    }

    moveCtx.studentId = studentId;
    moveCtx.fromTrip = fromTripName;

    const overlay = $("#moveModalOverlay");
    const student = students.find(s => s.id === studentId);
    const studentLabel = student ? `${student.name} (Grade ${student.grade})` : `ID ${studentId}`;
    
    // Populate student preferences
    const preferencesContainer = $("#modalStudentPreferences");
    if (student && student.prefs && student.prefs.length > 0) {
      const preferencesHTML = student.prefs.map((pref, index) => {
        const prefNumber = index + 1;
        const isCurrentTrip = fromTripName && pref.toLowerCase() === String(fromTripName).toLowerCase();
        const currentClass = isCurrentTrip ? 'current-preference' : '';
        return `
          <div class="preference-item ${currentClass}">
            <span class="preference-number">${prefNumber}</span>
            <span class="preference-name">${pref}</span>
            ${isCurrentTrip ? '<span class="current-label">Current</span>' : ''}
          </div>
        `;
      }).join("");
      preferencesContainer.innerHTML = preferencesHTML;
    } else {
      preferencesContainer.innerHTML = '<div class="preference-item no-preferences">No preferences listed</div>';
    }
    
    $("#moveModalStudent").textContent = studentLabel;
    $("#moveModalTitle").textContent = student ? student.name : 'Student Details';
    const genderLine = student ? (student.genderRaw && student.genderRaw.trim() !== '' ? student.genderRaw : (student.gender || 'Unknown')) : '';
    $("#moveModalGender").textContent = `Gender: ${genderLine}`;
    $("#moveModalParticipation").textContent = student && student.participationFactors ? `Participation factors: ${student.participationFactors}` : 'Participation factors: None';
    $("#moveModalLeadership").textContent = student && student.studentLeadership ? `Leadership interest: ${student.studentLeadership}` : 'Leadership interest: None';

    overlay.hidden = false;
  }

  // Helper: open move modal with a preselected destination and optional warning
  function openMoveModalForDestination(studentId, fromTripLower, destTripLower, warningMsg) {
    // This helper is now replaced by the separate warning modal; keep for safety if called elsewhere
    openMoveWarningModal(studentId, fromTripLower, destTripLower, warningMsg);
  }

  // ===== Separate Move Warning Modal (Overrides) =====
  let pendingMoveCtx = null; // { studentId, fromTripLower, destTripLower }
  function openMoveWarningModal(studentId, fromTripLower, destTripLower, warningMsg){
    pendingMoveCtx = { studentId, fromTripLower, destTripLower };
    const overlay = document.querySelector('#moveWarningModalOverlay');
    const text = document.querySelector('#moveWarningText');
    const cap = document.querySelector('#moveWarningOverrideCapacity');
    const sep = document.querySelector('#moveWarningOverrideSeparation');
    if (!overlay) return;
    if (text) text.textContent = warningMsg || 'This move is blocked by current rules.';
    if (cap) cap.checked = false;
    if (sep) sep.checked = false;
    overlay.hidden = false;
  }
  function closeMoveWarningModal(){
    const overlay = document.querySelector('#moveWarningModalOverlay');
    if (overlay) overlay.hidden = true;
    pendingMoveCtx = null;
  }

  function closeMoveModal() {
    $("#moveModalOverlay").hidden = true;
    moveCtx.studentId = null;
    moveCtx.fromTrip = null;
  }

  // Utility: find trip key by case-insensitive match
  function findTripKeyInsensitive(nameLower) {
    for (const key of Object.keys(trips)) {
      if (key.toLowerCase() === nameLower) return key;
    }
    return null;
  }

  // Core move operation (can override capacity and separation)
  function moveStudentToTrip(studentId, newTripName, overrideCapacity = false, overrideSeparation = false) {
    const newKey = findTripKeyInsensitive(newTripName.toLowerCase());
    if (!newKey) return { ok: false, msg: "Trip not found." };

    const student = students.find(s => s.id === studentId);
    if (!student) return { ok: false, msg: "Student not found." };

    // Locate current trip (if any)
    let currentTripKey = null;
    for (const [k, t] of Object.entries(trips)) {
      if (t.assigned.some(st => st.id === studentId)) { currentTripKey = k; break; }
    }

    // Remove from current trip, if present
    if (currentTripKey) {
      const t = trips[currentTripKey];
      t.assigned = t.assigned.filter(st => st.id !== studentId);
    }

    // Capacity check unless overridden
    const dest = trips[newKey];
    if (!overrideCapacity && dest.assigned.length >= dest.capacity) {
      return { ok: false, msg: "Destination trip is full. Enable override to force the move." };
    }

    // Separation check unless overridden
    if (!overrideSeparation && tripHasConflictFor(studentId, dest)) {
      return { ok: false, msg: "This move violates a separation rule. Enable 'override separation' to proceed." };
    }

    // Add to destination
    dest.assigned.push(student);

    // Update 'placed' record
    const rec = placed.find(p => p.Id === student.id);
    const prefIdx = (() => {
      const idx = student.prefs.findIndex(p => p === newKey);
      return idx >= 0 ? (idx + 1) : null; // null => Manual placement
    })();

    if (rec) {
      rec.AssignedTrip = newKey;
      rec.AssignedPrefIndex = prefIdx;
    } else {
      // If they weren't in 'placed' (edge case), add them
      placed.push({
        Id: student.id,
        Name: student.name,
        Grade: student.grade,
        AssignedTrip: newKey,
        AssignedPrefIndex: prefIdx
      });
      // Also remove from 'unplaced' if present
      unplaced = unplaced.filter(u => u.id !== studentId);
    }

    return { ok: true };
  }
  
  // ===== CSV handling =====
  function parseCsvFile(file, cb) {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: "greedy",
      dynamicTyping: false,
      complete: (res) => cb(null, res.data),
      error: (err) => cb(err)
    });
  }
  
  // ===== Stepper/Wizard (clickable + gated) =====
  let currentStepIdx = 0;
  
  function getGateReason(step) {
    if (step === 1 && !csvLoaded) return "Upload your CSV first to configure Settings.";
    if (step === 2 && !csvLoaded) return "Upload your CSV first to proceed.";
    if (step === 2 && csvLoaded && !settingsConfirmed) return "Confirm Settings before generating.";
    return null;
  }
  function canGoTo(step) {
    if (step <= currentStepIdx) return true;
    if (step === 1) return csvLoaded;
    if (step === 2) return csvLoaded && settingsConfirmed;
    return false;
  }
  function setStepperState() {
    const steps = document.querySelectorAll("#stepper .step");
    steps.forEach(el => {
      const n = Number(el.dataset.step);
      el.classList.remove("active","done");
      el.setAttribute("aria-selected", String(n === currentStepIdx));
  
      const forward = n > currentStepIdx;
      const disabled = forward && !canGoTo(n);
      el.setAttribute("aria-disabled", String(disabled));
  
      if (n < currentStepIdx) el.classList.add("done");
      if (n === currentStepIdx) el.classList.add("active");
    });
  
    document.querySelectorAll(".step-pane").forEach(pane => {
      pane.style.display = pane.dataset.stepPane === String(currentStepIdx) ? "" : "none";
    });
  }
  function goTo(step) {
    if (!canGoTo(step)) { const reason = getGateReason(step); if (reason) showToast(reason); return; }
    currentStepIdx = step;
    setStepperState();
  }
  function confirmSettings() {
    // Check if all trips have capacity set
    const tripEntries = Object.entries(trips);
    const tripsWithoutCapacity = tripEntries.filter(([name, trip]) => trip.capacity === 0);
    
    if (tripsWithoutCapacity.length > 0) {
      const tripNames = tripsWithoutCapacity.map(([name]) => name).join(", ");
      showToast(`Please set capacity for all trips. Missing: ${tripNames}`);
      return;
    }
    
    settingsConfirmed = true;
    setStepperState();
  }
  document.querySelectorAll("#stepper .step").forEach(btn => {
    btn.addEventListener("click", () => { const target = Number(btn.dataset.step); goTo(target); });
  });
  
  // ===== File Input Text Update =====
  function updateFileInputText(file) {
    // No visual changes to upload box
  }
  
  // ===== Separation UI wiring =====
  function populateSeparationSelect() {
    const container = $("#sepStudentList");
    container.innerHTML = "";
    
    const sortedStudents = students.slice().sort((a, b) => a.name.localeCompare(b.name));
    
    if (sortedStudents.length === 0) {
      container.innerHTML = '<div class="no-students-message">No students loaded</div>';
      return;
    }
    
    sortedStudents.forEach(s => {
      const div = document.createElement("div");
      div.className = "student-checkbox-item";
      div.dataset.studentId = s.id;
      div.dataset.searchName = s.name.toLowerCase();
      div.innerHTML = `
        <input type="checkbox" id="sep-student-${s.id}" value="${s.id}" />
        <label for="sep-student-${s.id}">${s.name}</label>
      `;
      
      // Click anywhere on row to toggle checkbox
      div.addEventListener("click", (e) => {
        if (e.target.tagName !== "INPUT") {
          const cb = div.querySelector('input[type="checkbox"]');
          cb.checked = !cb.checked;
        }
      });
      
      container.appendChild(div);
    });
    
    updateRuleCountBadge();
  }

  function updateRuleCountBadge() {
    const badge = $("#ruleCountBadge");
    if (separationRules.length > 0) {
      badge.textContent = `(${separationRules.length} rule${separationRules.length > 1 ? 's' : ''})`;
    } else {
      badge.textContent = '';
    }
  }
  
  function renderSeparationRulesList() {
    const container = $("#separationRulesList");
    container.innerHTML = "";
    if (separationRules.length === 0) {
      container.innerHTML = `<p class="hint">No rules yet.</p>`;
      return;
    }
    separationRules.forEach((rule, idx) => {
      const names = rule.map(id => {
        const s = students.find(st => st.id === id);
        return s ? `${s.name} (${s.grade})` : `ID ${id}`;
      });
      const chips = names.map(n => `<span class="chip">${n}<span class="x" title="Remove from rule" data-action="removeMember" data-rule="${idx}" data-name="${n}">×</span></span>`).join("");
  
      const html = `
        <div class="rule-card" data-rule-index="${idx}">
          <div class="rule-title">Rule ${idx+1}</div>
          <div class="rule-chips">${chips}</div>
          <div class="rule-actions">
            <button class="btn subtle" data-action="deleteRule" data-rule="${idx}">Delete Rule</button>
          </div>
        </div>
      `;
      container.insertAdjacentHTML("beforeend", html);
    });
  
    // Delete rule
    container.querySelectorAll('[data-action="deleteRule"]').forEach(btn => {
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.rule);
        separationRules.splice(i, 1);
        rebuildIncompatibilityIndex();
        renderSeparationRulesList();
        showToast("Rule removed.");
      });
    });
    
    updateRuleCountBadge();
  }
  
  $("#addSeparationRule").addEventListener("click", () => {
    const checkboxes = document.querySelectorAll("#sepStudentList input[type='checkbox']:checked");
    const selected = Array.from(checkboxes).map(cb => Number(cb.value));
    const uniq = Array.from(new Set(selected));
    
    if (uniq.length < 2) {
      showToast("Select at least two students for a rule.");
      return;
    }
    
    separationRules.push(uniq);
    rebuildIncompatibilityIndex();
    renderSeparationRulesList();
    
    // Clear all checkboxes
    checkboxes.forEach(cb => cb.checked = false);
    
    updateRuleCountBadge();
    showToast("Separation rule added.");
  });

  // Clear selection button
  const clearSepBtn = document.querySelector("#clearSepSelection");
  if (clearSepBtn) {
    clearSepBtn.addEventListener("click", () => {
      document.querySelectorAll("#sepStudentList input[type='checkbox']").forEach(cb => cb.checked = false);
    });
  }

  // Search functionality
  const sepSearchInput = document.querySelector("#sepSearchInput");
  if (sepSearchInput) {
    sepSearchInput.addEventListener("input", (e) => {
      const query = e.target.value.toLowerCase().trim();
      document.querySelectorAll("#sepStudentList .student-checkbox-item").forEach(item => {
        const name = item.dataset.searchName || "";
        item.classList.toggle("hidden", query && !name.includes(query));
      });
    });
  }

  
  // ===== Wiring: Step 1 (Upload) =====
  $("#studentsFile").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    updateFileInputText(file);
    
    // Hide preview when new file is selected
    $("#csvPreview").style.display = "none";
    
    if (!file) return;
    parseCsvFile(file, (err, rows) => {
      if (err) { alert("Failed to parse CSV"); return; }
      try {
        students = parseStudentsCsv(rows);
        
        if (students.length === 0) {
          throw new Error(`No students found. Please check your CSV data.`);
        }
        
        trips = buildTripsFromPreferences(students);

        // Clear any previous rules/index
        separationRules = [];
        incompatibleById.clear();

        // Show CSV preview
        renderCsvPreview();

        renderCapacityEditor();
        updateNextButtonState(); // Set initial button state
        populateSeparationSelect();
        renderSeparationRulesList();

        csvLoaded = true;
        $("#toStep1").disabled = false;
        setStepperState(); // enable step 1
        showToast(`CSV loaded. ${students.length} students found. Settings unlocked.`);
      } catch (ex) {
        console.error(ex);
        alert("CSV format error: " + ex.message + "\n\nExpected headers:\n- Name?\n- What are your trip preferences? [Trip Name]\n- What are your trip preferences? [Another Trip Name]");
      }
    });
  });
  
  // Optional step buttons as shortcuts
  $("#toStep1").addEventListener("click", () => goTo(1));
  $("#toStep2").addEventListener("click", () => { confirmSettings(); goTo(2); });
  
  
// ===== Wiring: Step 2 (Generate & Results) =====
function runGeneration() {
  const btn = $("#assignBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Generating..."; }
  const metrics = assignStudentsRoundRobin();
  renderPreferenceMatrix();
  renderRosters();
  renderUnplaced();
  updateDownloadButtonState();
  if (btn) { btn.disabled = false; btn.textContent = "Generate Assignments"; }
  showToast(`Assignments completed! ${metrics.placed} students placed, ${metrics.unplaced} unplaced.`);
}

$("#assignBtn").addEventListener("click", runGeneration);

  
  
  $("#downloadBtn").addEventListener("click", () => {
    const rows = placed.map(p => ({
      "Student Id": p.Id,
      "Student Name": p.Name,
      "Grade Level": p.Grade,
      "Assigned Trip": p.AssignedTrip,
      "Assigned Preference #": Number.isFinite(p.AssignedPrefIndex) ? p.AssignedPrefIndex : "Manual"
    }));
    for (const s of unplaced) {
      rows.push({
        "Student Id": s.id,
        "Student Name": s.name,
        "Grade Level": s.grade,
        "Assigned Trip": "",
        "Assigned Preference #": ""
      });
    }
    downloadCSV("trip-placement-results.csv", rows);
    showToast("Results CSV downloaded.");
  });

  // ===== Modal Event Listeners =====
  // Open modal when clicking a student in rosters (event delegation)
  $("#rosters").addEventListener("click", (e) => {
    const nameEl = e.target.closest(".student-name-text.clickable");
    if (!nameEl) return;

    const studentId = Number(nameEl.dataset.studentId);
    // Infer the trip from the containing roster card
    const rosterItem = nameEl.closest(".roster-item");
    const tripLower = rosterItem?.dataset.tripName;
    if (!Number.isFinite(studentId) || !tripLower) return;

    // Only open modal if we're on step 2 (results page)
    const currentStep = document.querySelector('.step[aria-selected="true"]');
    if (!currentStep || currentStep.dataset.step !== '2') return;

    openMoveModal(studentId, tripLower);
  });

  // Open modal when clicking a student in unplaced (event delegation)
  const unplacedContainer = document.querySelector('#unplaced');
  if (unplacedContainer) {
    unplacedContainer.addEventListener("click", (e) => {
      const nameEl = e.target.closest(".student-name-text.clickable");
      if (!nameEl) return;

      const studentId = Number(nameEl.dataset.studentId);
      if (!Number.isFinite(studentId)) return;

      // Only open modal if we're on step 2 (results page)
      const currentStep = document.querySelector('.step[aria-selected="true"]');
      if (!currentStep || currentStep.dataset.step !== '2') return;

      openMoveModal(studentId, null);
    });

    // Keyboard activation for unplaced
    unplacedContainer.addEventListener("keydown", (e) => {
      const nameEl = e.target.closest(".student-name-text.clickable");
      if (!nameEl) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const studentId = Number(nameEl.dataset.studentId);
        if (!Number.isFinite(studentId)) return;

        const currentStep = document.querySelector('.step[aria-selected="true"]');
        if (!currentStep || currentStep.dataset.step !== '2') return;

        openMoveModal(studentId, null);
      }
    });
  }

  // Also allow keyboard enter/space activation on the name
  $("#rosters").addEventListener("keydown", (e) => {
    const nameEl = e.target.closest(".student-name-text.clickable");
    if (!nameEl) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const studentId = Number(nameEl.dataset.studentId);
      const rosterItem = nameEl.closest(".roster-item");
      const tripLower = rosterItem?.dataset.tripName;
      if (!Number.isFinite(studentId) || !tripLower) return;
      
      // Only open modal if we're on step 2 (results page)
      const currentStep = document.querySelector('.step[aria-selected="true"]');
      if (!currentStep || currentStep.dataset.step !== '2') return;
      
      openMoveModal(studentId, tripLower);
    }
  });

  // ===== Drag & Drop between rosters (Step 2 only) =====
  (function setupDragAndDrop(){
    const rostersEl = document.querySelector('#rosters');
    const unplacedEl = document.querySelector('#unplaced');
    if (!rostersEl) return;

    let draggingStudentId = null;
    let dragSourceTripLower = null;

    // Start dragging: record student id and source trip
    const onDragStart = (e) => {
      const row = e.target.closest('.student-row[draggable="true"]');
      if (!row) return;
      // Only on step 2
      const currentStep = document.querySelector('.step[aria-selected="true"]');
      if (!currentStep || currentStep.dataset.step !== '2') { e.preventDefault(); return; }

      const studentId = Number(row.dataset.studentId);
      const rosterItem = row.closest('.roster-item');
      const tripLower = rosterItem?.dataset.tripName;
      if (!Number.isFinite(studentId)) { e.preventDefault(); return; }

      draggingStudentId = studentId;
      dragSourceTripLower = tripLower;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(studentId));
      row.classList.add('dragging');
    };
    rostersEl.addEventListener('dragstart', onDragStart);
    if (unplacedEl) unplacedEl.addEventListener('dragstart', onDragStart);

    const onDragEnd = () => {
      document.querySelectorAll('.roster-content[data-drop-target="true"]').forEach(el => el.classList.remove('drag-over'));
      document.querySelectorAll('.student-row.dragging').forEach(el => el.classList.remove('dragging'));
      draggingStudentId = null;
      dragSourceTripLower = null;
    };
    rostersEl.addEventListener('dragend', onDragEnd);
    if (unplacedEl) unplacedEl.addEventListener('dragend', onDragEnd);

    // Allow drop on roster content areas and headers
    rostersEl.addEventListener('dragover', (e) => {
      const dropZone = e.target.closest('.roster-content[data-drop-target="true"], .roster-header[data-drop-target="true"]');
      if (!dropZone) return;
      const currentStep = document.querySelector('.step[aria-selected="true"]');
      if (!currentStep || currentStep.dataset.step !== '2') return;
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });

    rostersEl.addEventListener('dragleave', (e) => {
      const dropZone = e.target.closest('.roster-content[data-drop-target="true"], .roster-header[data-drop-target="true"]');
      if (!dropZone) return;
      dropZone.classList.remove('drag-over');
    });

    // Perform the move on drop
    rostersEl.addEventListener('drop', (e) => {
      const dropZone = e.target.closest('.roster-content[data-drop-target="true"], .roster-header[data-drop-target="true"]');
      if (!dropZone) return;
      const currentStep = document.querySelector('.step[aria-selected="true"]');
      if (!currentStep || currentStep.dataset.step !== '2') return;
      e.preventDefault();
      dropZone.classList.remove('drag-over');

      const rosterItem = dropZone.closest('.roster-item');
      const destTripLower = rosterItem?.dataset.tripName;
      const destTripDisplayName = rosterItem?.dataset.tripDisplayName || destTripLower;
      const studentIdStr = e.dataTransfer.getData('text/plain');
      const studentId = Number(studentIdStr || draggingStudentId);
      if (!Number.isFinite(studentId) || !destTripLower) return;

      // If dropping into same trip, ignore
      if (dragSourceTripLower && destTripLower === dragSourceTripLower) return;

      const res = moveStudentToTrip(studentId, destTripLower, false, false);
      if (!res.ok) {
        // Open separate warning modal for overrides
        openMoveWarningModal(studentId, dragSourceTripLower, destTripLower, res.msg || 'Move failed. You can override to force the move.');
        return;
      }

      // Re-render UI to reflect move
      renderRosters();
      renderUnplaced();
      updateDownloadButtonState();
      showToast(`Moved to ${destTripDisplayName}.`);
    });
  })();

  // Modal buttons
  $("#modalCancel").addEventListener("click", closeMoveModal);
  $("#moveModalOverlay").addEventListener("click", (e) => {
    // click outside modal closes
    if (e.target.id === "moveModalOverlay") closeMoveModal();
  });
  // Removed move action buttons; modal is read-only now
  
  // ===== First Choice Modal Event Listeners =====
  $("#firstChoiceModalClose").addEventListener("click", closeFirstChoiceModal);
  $("#firstChoiceModalOverlay").addEventListener("click", (e) => {
    // click outside modal closes
    if (e.target.id === "firstChoiceModalOverlay") closeFirstChoiceModal();
  });

  // ===== Preference Level Modal Event Listeners =====
  $("#preferenceLevelModalClose").addEventListener("click", closePreferenceLevelModal);
  $("#preferenceLevelModalOverlay").addEventListener("click", (e) => {
    // click outside modal closes
    if (e.target.id === "preferenceLevelModalOverlay") closePreferenceLevelModal();
  });

  // ===== Participation Factors Modal Event Listeners =====
  $("#participationFactorsModalClose").addEventListener("click", closeParticipationFactorsModal);
  $("#participationFactorsModalOverlay").addEventListener("click", (e) => {
    // click outside modal closes
    if (e.target.id === "participationFactorsModalOverlay") closeParticipationFactorsModal();
  });

  // ===== Student Leadership Modal Event Listeners =====
  $("#studentLeadershipModalClose").addEventListener("click", closeStudentLeadershipModal);
  $("#studentLeadershipModalOverlay").addEventListener("click", (e) => {
    // click outside modal closes
    if (e.target.id === "studentLeadershipModalOverlay") closeStudentLeadershipModal();
  });

  // ===== Move Warning Modal Event Listeners =====
  const moveWarnCancel = document.querySelector('#moveWarningCancel');
  if (moveWarnCancel) moveWarnCancel.addEventListener('click', closeMoveWarningModal);
  const moveWarnOverlay = document.querySelector('#moveWarningModalOverlay');
  if (moveWarnOverlay) moveWarnOverlay.addEventListener('click', (e) => {
    if (e.target.id === 'moveWarningModalOverlay') closeMoveWarningModal();
  });
  const moveWarnProceed = document.querySelector('#moveWarningProceed');
  if (moveWarnProceed) moveWarnProceed.addEventListener('click', () => {
    if (!pendingMoveCtx) { closeMoveWarningModal(); return; }
    const { studentId, destTripLower } = pendingMoveCtx;
    const overrideCapacity = !!document.querySelector('#moveWarningOverrideCapacity')?.checked;
    const overrideSeparation = !!document.querySelector('#moveWarningOverrideSeparation')?.checked;
    const res = moveStudentToTrip(studentId, destTripLower, overrideCapacity, overrideSeparation);
    if (!res.ok) {
      showToast(res.msg || 'Move failed.');
      return;
    }
    closeMoveWarningModal();
    renderRosters();
    renderUnplaced();
    updateDownloadButtonState();
    const rosterItem = document.querySelector(`.roster-item[data-trip-name="${destTripLower}"]`);
    const displayName = rosterItem?.dataset.tripDisplayName || destTripLower;
    showToast(`Moved to ${displayName}.`);
  });

  // ===== Comment Icon Click Handlers =====
  // Use event delegation for dynamically created elements
  document.addEventListener("click", (e) => {
    const commentIcon = e.target.closest(".comment-icon");
    if (commentIcon) {
      e.stopPropagation();
      const studentId = Number(commentIcon.dataset.studentId);
      const factors = decodeURIComponent(commentIcon.dataset.factors);
      showParticipationFactors(studentId, factors);
      return;
    }
    
    const leadershipIcon = e.target.closest(".leadership-icon");
    if (leadershipIcon) {
      e.stopPropagation();
      const studentId = Number(leadershipIcon.dataset.studentId);
      const leadership = decodeURIComponent(leadershipIcon.dataset.leadership);
      showStudentLeadership(studentId, leadership);
      return;
    }
  });

  // ===== Matrix Count Cell Click Handlers =====
  // Use event delegation for dynamically created elements
  document.addEventListener("click", (e) => {
    const countCell = e.target.closest(".clickable-count");
    if (!countCell) return;
    
    // Only open modal if we're on step 2 (results page)
    const currentStep = document.querySelector('.step[aria-selected="true"]');
    if (!currentStep || currentStep.dataset.step !== '2') return;
    
    const tripName = decodeURIComponent(countCell.dataset.trip);
    const preferenceLevel = parseInt(countCell.dataset.preferenceLevel);
    const count = parseInt(countCell.dataset.count);
    
    if (count > 0) {
      showPreferenceLevelStudents(tripName, preferenceLevel, count);
    }
  });

  // Also handle keyboard activation
  document.addEventListener("keydown", (e) => {
    const countCell = e.target.closest(".clickable-count");
    if (!countCell) return;
    
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      
      // Only open modal if we're on step 2 (results page)
      const currentStep = document.querySelector('.step[aria-selected="true"]');
      if (!currentStep || currentStep.dataset.step !== '2') return;
      
      const tripName = decodeURIComponent(countCell.dataset.trip);
      const preferenceLevel = parseInt(countCell.dataset.preferenceLevel);
      const count = parseInt(countCell.dataset.count);
      
      if (count > 0) {
        showPreferenceLevelStudents(tripName, preferenceLevel, count);
      }
    }
  });

  // Init
  setStepperState();
  
  
  // ===== Custom tooltip for gender badges =====
  (function setupGenderTooltip(){
    let tipEl = document.getElementById('genderTooltip');
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.id = 'genderTooltip';
      tipEl.style.position = 'fixed';
      tipEl.style.zIndex = '99999';
      tipEl.style.pointerEvents = 'none';
      tipEl.style.padding = '6px 10px';
      tipEl.style.borderRadius = '8px';
      tipEl.style.fontSize = '12px';
      tipEl.style.fontWeight = '700';
      tipEl.style.color = 'var(--text)';
      tipEl.style.background = 'var(--surface)';
      tipEl.style.border = '1px solid var(--border)';
      tipEl.style.boxShadow = 'var(--shadow)';
      tipEl.style.backdropFilter = 'saturate(180%) blur(10px)';
      tipEl.style.webkitBackdropFilter = 'saturate(180%) blur(10px)';
      tipEl.style.transform = 'translate(-50%, -100%)';
      tipEl.style.display = 'none';
      document.body.appendChild(tipEl);
    }

    let showTimer = null;
    let hideTimer = null;
    let currentBadge = null;
    let pendingText = '';
    let pendingX = 0;
    let pendingY = 0;

    function showTip(text, x, y){
      tipEl.textContent = text;
      tipEl.style.left = `${x}px`;
      tipEl.style.top = `${y - 12}px`;
      tipEl.style.display = 'block';
    }
    function scheduleShow(delayMs = 300){
      clearTimeout(showTimer);
      showTimer = setTimeout(() => {
        showTip(pendingText, pendingX, pendingY);
      }, delayMs);
    }
    function hideTipImmediate(){ tipEl.style.display = 'none'; }
    function scheduleHide(delayMs = 120){
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        hideTipImmediate();
      }, delayMs);
    }

    document.addEventListener('mouseover', (e) => {
      const badge = e.target.closest('.gender-badge');
      if (!badge) return;
      clearTimeout(hideTimer);
      currentBadge = badge;
      const raw = badge.getAttribute('data-gender');
      pendingText = raw ? decodeURIComponent(raw) : (badge.getAttribute('aria-label') || '').replace(/^Gender:\s*/, '') || 'Unknown';
      const rect = badge.getBoundingClientRect();
      pendingX = rect.left + rect.width / 2;
      pendingY = rect.top;
      scheduleShow(300);
    });
    document.addEventListener('mousemove', (e) => {
      if (currentBadge) {
        pendingX = e.clientX;
        pendingY = e.clientY;
      }
      if (tipEl.style.display === 'block') {
        tipEl.style.left = `${e.clientX}px`;
        tipEl.style.top = `${e.clientY - 16}px`;
      }
    });
    document.addEventListener('mouseout', (e) => {
      if (e.target.closest('.gender-badge')) {
        currentBadge = null;
        scheduleHide(120);
      }
    });
    document.addEventListener('scroll', () => { if (tipEl.style.display === 'block') hideTipImmediate(); }, true);
  })();

  // Render preference matrix when details is opened
  const prefMatrixDetails = document.querySelector('.info-section:has(#preferenceMatrix)');
  if (prefMatrixDetails) {
    prefMatrixDetails.addEventListener('toggle', () => {
      if (prefMatrixDetails.open) {
        const matrixContainer = document.querySelector('#preferenceMatrix');
        if (matrixContainer && (!matrixContainer.innerHTML || matrixContainer.innerHTML.trim() === '')) {
          renderPreferenceMatrix();
        }
      }
    });
  }
