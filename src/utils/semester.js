const SEMESTER_ORDER = {
    FIRST: 1,
    SUMMER: 2,
    SECOND: 3,
    WINTER: 4,
};

export function latestActiveSemester(semesters) {
    return semesters
        .filter((semester) => semester.semester_status === 'ACTIVE')
        .sort((a, b) =>
            b.year - a.year ||
            (SEMESTER_ORDER[b.semester_] || 0) - (SEMESTER_ORDER[a.semester_] || 0),
        )[0] || null;
}
