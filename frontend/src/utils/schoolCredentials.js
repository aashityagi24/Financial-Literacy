const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

// Stops spreadsheet apps from running a cell as a formula.
const safeText = (value) => {
  const text = String(value ?? '');
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
};

const STATUS_TEXT = {
  custom: '(changed or custom password)',
  not_set: '(no password set)',
};

export const buildFamilyCredentialsCsv = ({ students }, knownPasswords = {}) => {
  let missing = 0;
  const seenMissing = new Set();
  const passwordFor = (account) => {
    const password = account.password || knownPasswords[account.user_id];
    if (password) return password;
    if (!seenMissing.has(account.user_id)) {
      seenMissing.add(account.user_id);
      missing += 1;
    }
    return STATUS_TEXT[account.password_status];
  };

  const parentSlots = Math.max(1, ...students.map((s) => s.parents.length));
  const headers = ['Student Name', 'Grade', 'Class', 'Teacher', 'Student User ID', 'Student Password', 'Student Email'];
  for (let i = 0; i < parentSlots; i += 1) {
    const label = i === 0 ? 'Parent' : `Parent ${i + 1}`;
    headers.push(`${label} Name`, `${label} User ID`, `${label} Password`);
  }

  const rows = students.map((s) => {
    const grade = s.grade === 0 ? 'Kindergarten' : s.grade;
    const cells = [
      safeText(s.name), safeText(grade), safeText(s.class_name), safeText(s.teacher_name),
      safeText(s.login), passwordFor(s), safeText(s.email),
    ];
    for (let i = 0; i < parentSlots; i += 1) {
      const parent = s.parents[i];
      cells.push(...(parent ? [safeText(parent.name), safeText(parent.login), passwordFor(parent)] : ['', '', '']));
    }
    return cells;
  });

  const csv = [headers, ...rows].map((row) => row.map(quote).join(',')).join('\r\n');
  return { csv, missing };
};

export const downloadFamilyCredentials = (data, knownPasswords) => {
  const { csv, missing } = buildFamilyCredentialsCsv(data, knownPasswords);
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  const school = (data.school_name || 'school').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  link.href = url;
  link.download = `${school}_login_details_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  return missing;
};
