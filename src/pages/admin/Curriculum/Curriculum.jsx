import { useState, useEffect, useRef } from 'react';
import './Curriculum.css';
import axios from 'axios';
import * as XLSX from 'xlsx';
import searchIcon from '../../../assets/icons/sear.png';
import downloadIcon from '../../../assets/icons/down.png';

const THIS_YEAR = new Date().getFullYear();
const CURRENT_YEAR = THIS_YEAR + 1;
const YEAR_TABS = [THIS_YEAR - 2, THIS_YEAR - 1, THIS_YEAR, THIS_YEAR + 1];
const CATEGORY_LABEL = {
    MAJOR_REQUIRED: '전공필수', MAJOR_ELECTIVE: '전공', GENERAL_ELECTIVE: '교양',
    FREE_ELECTIVE: '일반선택', TEACHER_EDUCATION: '교직',
};

const SEMESTER_LABEL = { FIRST: '1학기', SUMMER: '여름학기', SECOND: '2학기', WINTER: '겨울학기' };
const semesterText = (s) => (s ? `${s.year}년 ${SEMESTER_LABEL[s.semester_] || s.semester_}` : '-');
const emptyForm = {
    semester_id: '', major_id: '', grade: '',
    course_name: '', course_code: '', course_category: '', credit: '', lecture: '', practice: '',
};
const isNonNegativeInt = (v) => v !== '' && Number.isInteger(Number(v)) && Number(v) >= 0;
const BULK_COLUMNS = ['연도', '학기', '전공코드', '학년', '과목코드', '과목명', '교과구분', '학점', '이론', '실습'];
const BULK_SEMESTER = { '1학기': 'FIRST', '2학기': 'SECOND' };
const BULK_MAJORS = [
    ['인공지능시스템학과', 'A701'],
    ['심화컴퓨팅전공', 'A70201'],
    ['첨단AI컴퓨팅전공', 'A70202'],
    ['AI자율학부', 'A703'],
    ['심화컴퓨팅전공', '1O0209'],
    ['첨단컴퓨팅연구전공', '1O0210'],
    ['인공지능컴퓨팅전공', '1O0208'],
    ['글로벌소프트웨어융합전공', '1O0204'],
    ['컴퓨터학부', '1O02'],
    ['플랫폼소프트웨어전공', '1O0205'],
    ['데이터과학전공', '1O0206'],
    ['ICT융합학과', '1O15'],
    ['컴퓨터학부', '21153'],
    ['ICT융합전공', '2115302'],
    ['디지털융합전공', '2115303'],
    ['정보과학과', '21168'],
    ['데이터융합컴퓨팅학과', '21180'],
    ['ABB융합전공', '211A2'],
    ['정보보호학과', '2111U'],
    ['산업대학원컴퓨터공학전공', '2260108'],
];
const BULK_CATEGORY = Object.fromEntries(Object.entries(CATEGORY_LABEL).map(([value, label]) => [label, value]));

export default function Curriculum() {
    const [searchTerm, setSearchTerm] = useState('');
    const [curriculumList, setCurriculumList] = useState([]);
    const [courseLinks, setCourseLinks] = useState([]);
    const [semesters, setSemesters] = useState([]);
    const [majors, setMajors] = useState([]);
    const [loading, setLoading] = useState(true);
    const [panelOpen, setPanelOpen] = useState(false);
    const [form, setForm] = useState(emptyForm);
    const [selectedYear, setSelectedYear] = useState(CURRENT_YEAR);
    const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
    const [bulkBusy, setBulkBusy] = useState(false);
    const fileInputRef = useRef(null);

    const handleSort = (key) => {
        setSortConfig((prev) => ({ key, direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc' }));
    };

    useEffect(() => {
        const fetchAll = async () => {
            try {
                const [curRes, ccRes, semRes, majorRes] = await Promise.all([
                    axios.get('/api/curriculums'),
                    axios.get('/api/course-curriculums'),
                    axios.get('/api/semesters'),
                    axios.get('/api/majors'),
                ]);
                setCurriculumList(curRes.data);
                setCourseLinks(ccRes.data);
                setSemesters(semRes.data);
                setMajors(majorRes.data);
            } catch (error) {
                console.error('Error fetching curriculums:', error);
            } finally {
                setLoading(false);
            }
        };
        fetchAll();
    }, []);

    const yearSemesters = semesters.filter((s) => s.year === selectedYear);
    const coursesByCurriculum = {};
    courseLinks.forEach((cc) => {
        (coursesByCurriculum[cc.curriculum?.id] ||= []).push(cc);
    });
    const rows = curriculumList
        .filter((c) => c.semester?.year === selectedYear)
        .sort((a, b) =>
            a.major.major_name.localeCompare(b.major.major_name, 'ko') ||
            a.grade - b.grade ||
            a.semester.semester_.localeCompare(b.semester.semester_))
        .flatMap((c) => {
            const links = coursesByCurriculum[c.id] || [];
            return links.length > 0
                ? links.map((cc) => ({ key: `${c.id}-${cc.id}`, curriculum: c, course: cc.master_course_id, category: cc.course_category }))
                : [{ key: `${c.id}-none`, curriculum: c, course: null, category: null }];
        });

    const term = searchTerm.toLowerCase();
    const filteredList = rows.filter(
        ({ curriculum: c, course }) =>
            c.major?.major_name?.toLowerCase().includes(term) ||
            semesterText(c.semester).includes(searchTerm) ||
            `${c.grade}학년`.includes(searchTerm) ||
            course?.course_name?.toLowerCase().includes(term) ||
            course?.course_code?.toLowerCase().includes(term));

    const compareValues = (a, b) => {
        if (typeof a === 'number' && typeof b === 'number') return a - b;
        if (typeof a === 'boolean') return a === b ? 0 : a ? -1 : 1;
        return String(a).localeCompare(String(b), 'ko', { numeric: true });
    };

    const sortValue = ({ curriculum: c, course, category }) => {
        switch (sortConfig.key) {
            case 'semester': return c.semester?.semester_ === 'FIRST' ? 1 : 2;
            case 'major': return c.major?.major_name || '';
            case 'grade': return c.grade;
            case 'code': return course?.course_code || '';
            case 'name': return course?.course_name || '';
            case 'credit': return course?.credit ?? -1;
            case 'category': return category ? Object.keys(CATEGORY_LABEL).indexOf(category) : 99;
            default: return 0;
        }
    };

    const sortedList = sortConfig.key
        ? [...filteredList].sort((a, b) => {
            const result = compareValues(sortValue(a), sortValue(b));
            return sortConfig.direction === 'asc' ? result : -result;
        })
        : filteredList;

    const handleSubmit = async (e) => {
        e.preventDefault();
        const grade = Number(form.grade);
        if (!form.semester_id || !form.major_id)
            return alert('학기와 전공을 선택해주세요.');
        if (!Number.isInteger(grade) || grade < 1)
            return alert('학년은 1 이상의 정수여야 합니다.');

        const courseName = form.course_name.trim();
        const courseCode = form.course_code.trim();
        
        if (!courseName || !courseCode)
            return alert('과목명과 과목코드를 입력해주세요.');
        if (!form.course_category) 
        return alert('교과구분을 선택해주세요.');
        if (![form.credit, form.lecture, form.practice].every(isNonNegativeInt))
            return alert('학점·이론·실습은 0 이상의 정수여야 합니다.');

        const semesterId = Number(form.semester_id);
        const majorId = Number(form.major_id);

        try {
            let curriculum = curriculumList.find(
                (c) => c.semester?.id === semesterId && c.major?.id === majorId && c.grade === grade);
            if (!curriculum) {
                curriculum = (await axios.post('/api/curriculums', { semester_id: semesterId, major_id: majorId, grade })).data;
            }

            const masterCourses = (await axios.get('/api/master-courses')).data;
            let course = masterCourses.find((c) =>
                courseCode === '(신규)' ? c.course_name === courseName : c.course_code === courseCode);
            if (!course) {
                course = (await axios.post('/api/master-courses', {
                    course_code: courseCode,
                    course_name: courseName,
                    course_en_name: '',
                    credit: Number(form.credit),
                    lecture: Number(form.lecture),
                    practice: Number(form.practice),
                    course_type: 'UNDERGRADUATE',
                    is_core: false,
                    course_status: 'ACTIVE',
                })).data;
            }

            await axios.post('/api/course-curriculums', {
                master_course_id: course.id,
                curriculum_id: curriculum.id,
                course_category: form.course_category,
            });

            const [curRes, ccRes] = await Promise.all([
                axios.get('/api/curriculums'),
                axios.get('/api/course-curriculums'),
            ]);
            setCurriculumList(curRes.data);
            setCourseLinks(ccRes.data);
            setForm(emptyForm);
            setPanelOpen(false);
        } catch (error) {
            alert(error.response?.status === 409
                ? '이미 이 커리큘럼에 등록된 과목입니다.'
                : '등록 실패\n' + (error.response?.data?.message || error.message));
        }
    };

    const handleDownloadTemplate = () => {
        const worksheet = XLSX.utils.aoa_to_sheet([BULK_COLUMNS]);
        worksheet['!cols'] = [{ wch: 12 }, { wch: 15 }, { wch: 14 }, { wch: 8 }, { wch: 15 }, { wch: 20 }, { wch: 40 }, { wch: 10 }, { wch: 10 }, { wch: 10 }];

        const guide = XLSX.utils.aoa_to_sheet([
            ['항목', '작성 방법'],
            ['연도', '예: 2027'],
            ['학기', '1학기 또는 2학기'],
            ['전공코드', '전공 코드 (예: 1O0208). 전공코드 시트 참고'],
            ['학년', '1 ~ 4. 대학원일 경우 1로 작성'],
            ['과목코드', '예: COMP0217. 과목 관리에 없으면 새 과목으로 등록됩니다'],
            ['과목명', '예: 자바프로그래밍'],
            ['교과구분', Object.values(CATEGORY_LABEL).join(', ')],
            ['학점', '0 이상의 정수'],
            ['이론', '0 이상의 정수'],
            ['실습', '0 이상의 정수'],
        ]);
        guide['!cols'] = [{ wch: 10 }, { wch: 70 }];

        const majorSheet = XLSX.utils.aoa_to_sheet([['전공명', '전공코드'], ...BULK_MAJORS]);
        majorSheet['!cols'] = [{ wch: 24 }, { wch: 12 }];

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, '커리큘럼등록양식');
        XLSX.utils.book_append_sheet(workbook, guide, '작성방법');
        XLSX.utils.book_append_sheet(workbook, majorSheet, '전공코드');
        XLSX.writeFile(workbook, '커리큘럼_다중_등록_양식.xlsx');
    };

    const parseBulkRows = (rawRows) => {
        const errors = [];
        const parsed = [];
        const isEmpty = (val) => val === undefined || val === null || String(val).trim() === '';

        rawRows.forEach((row, index) => {
            const rownum = index + 2;

            const missing = BULK_COLUMNS.filter((column) => isEmpty(row[column]));

            if (missing.length > 0) {
                errors.push(`엑셀 ${rownum}행: ${missing.join(', ')} 비어 있음`);
                return;
            }

            const year = Number(row['연도']);
            const semesterLabel = String(row['학기']).trim();
            const majorCode = String(row['전공코드']).trim();
            const grade = Number(row['학년']);
            const categoryLabel = String(row['교과구분']).trim();

            const semester = semesters.find((s) => s.year === year && s.semester_ === BULK_SEMESTER[semesterLabel]);
            if (!BULK_SEMESTER[semesterLabel])
                errors.push(`엑셀 ${rownum}행: 학기는 1학기 또는 2학기로 적어주세요`);
            else if (!semester)
                errors.push(`엑셀 ${rownum}행: ${year}년 ${semesterLabel} 학기 정보가 없습니다`);

            const major = majors.find((m) => m.major_code === majorCode);
            if (!major)
                errors.push(`엑셀 ${rownum}행: 전공코드 '${majorCode}'을(를) 찾을 수 없습니다`);

            if (!Number.isInteger(grade) || grade < 1)
                errors.push(`엑셀 ${rownum}행: 학년은 1 이상의 정수여야 합니다`);
            if (!BULK_CATEGORY[categoryLabel])
                errors.push(`엑셀 ${rownum}행: 교과구분은 ${Object.values(CATEGORY_LABEL).join(', ')} 중 하나여야 합니다`);
            if (!['학점', '이론', '실습'].every((column) => isNonNegativeInt(String(row[column]).trim())))
                errors.push(`엑셀 ${rownum}행: 학점·이론·실습은 0 이상의 정수여야 합니다`);

            if (semester && major) {
                parsed.push({
                    rownum,
                    semesterId: semester.id,
                    majorId: major.id,
                    grade,
                    courseCode: String(row['과목코드']).trim(),
                    courseName: String(row['과목명']).trim(),
                    category: BULK_CATEGORY[categoryLabel],
                    credit: Number(row['학점']),
                    lecture: Number(row['이론']),
                    practice: Number(row['실습']),
                });
            }
        });

        return { errors, parsed };
    };

    const registerBulkRows = async (rows) => {
        const curriculums = [...curriculumList];
        const masterCourses = (await axios.get('/api/master-courses')).data;
        let added = 0;
        let existed = 0;
        const failed = [];

        for (const row of rows) {
            try {
                let curriculum = curriculums.find(
                    (c) => c.semester?.id === row.semesterId && c.major?.id === row.majorId && c.grade === row.grade);
                if (!curriculum) {
                    curriculum = (await axios.post('/api/curriculums', { semester_id: row.semesterId, major_id: row.majorId, grade: row.grade })).data;
                    curriculums.push(curriculum);
                }

                let course = masterCourses.find((c) => c.course_code === row.courseCode);
                if (!course) {
                    course = (await axios.post('/api/master-courses', {
                        course_code: row.courseCode,
                        course_name: row.courseName,
                        course_en_name: '',
                        credit: row.credit,
                        lecture: row.lecture,
                        practice: row.practice,
                        course_type: 'UNDERGRADUATE',
                        is_core: false,
                        course_status: 'ACTIVE',
                    })).data;
                    masterCourses.push(course);
                }

                await axios.post('/api/course-curriculums', {
                    master_course_id: course.id,
                    curriculum_id: curriculum.id,
                    course_category: row.category,
                });
                added += 1;
            } catch (error) {
                if (error.response?.status === 409)
                    existed += 1;
                else
                    failed.push(`엑셀 ${row.rownum}행: ` + (error.response?.data?.message || error.message));
            }
        }

        return { added, existed, failed };
    };

    const handleBulkFileChange = (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (event) => {
            try {
                const workbook = XLSX.read(new Uint8Array(event.target.result), { type: 'array' });
                const worksheet = workbook.Sheets[workbook.SheetNames[0]];
                const rawRows = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

                if (rawRows.length === 0)
                    return alert('엑셀 파일이 비어있습니다. 확인 후 다시 시도해주세요.');

                const { errors, parsed } = parseBulkRows(rawRows);
                if (errors.length > 0) {
                    const shown = errors.slice(0, 20).join('\n');
                    const more = errors.length > 20 ? `\n...외 ${errors.length - 20}건` : '';
                    return alert('아래 내용을 수정한 뒤 다시 올려주세요. 아무것도 등록되지 않았습니다.\n\n' + shown + more);
                }

                if (parsed.length === 0)
                    return alert('엑셀 파일이 비어있습니다. 확인 후 다시 시도해주세요.');

                if (!window.confirm(`${parsed.length}건을 등록할까요?`)) return;

                setBulkBusy(true);
                const { added, existed, failed } = await registerBulkRows(parsed);

                const [curRes, ccRes] = await Promise.all([
                    axios.get('/api/curriculums'),
                    axios.get('/api/course-curriculums'),
                ]);
                setCurriculumList(curRes.data);
                setCourseLinks(ccRes.data);

                const failedText = failed.length > 0 ? '\n\n' + failed.slice(0, 20).join('\n') : '';
                alert(`등록 성공 ${added}건\n이미 등록됨 ${existed}건\n등록 실패 ${failed.length}건` + failedText);
            } catch (error) {
                alert('다중 등록 실패\n' + (error.response?.data?.message || error.message));
            } finally {
                setBulkBusy(false);
            }
        };
        reader.readAsArrayBuffer(file);
    };

    if (loading) {
        return <div className="Container">로딩 중...</div>;
    }

    return (
        <div className="Container">
            <div className="Header">
                <div>
                    <h1 className="page_title">커리큘럼 관리</h1>
                    <p className="page_subtitle">학년도별 학기·전공·학년별 커리큘럼을 등록하고 관리하는 페이지입니다.</p>
                </div>

                <div className="button_group">
                    <button type="button" className="btn" onClick={handleDownloadTemplate}>
                        <img src={downloadIcon} alt="다운로드 아이콘" className="btn_icon_img" />
                        기본 양식 다운로드
                    </button>
                    <button type="button" className="btn" onClick={() => fileInputRef.current?.click()} disabled={bulkBusy}>
                        <span className="btn_icon">+</span>
                        {bulkBusy ? '등록 중…' : '다중 등록'}
                    </button>
                    <button type="button" className="btn" onClick={() => setPanelOpen(true)}>
                        <span className="btn_icon">+</span>
                        커리큘럼 등록
                    </button>
                    <input type="file" ref={fileInputRef} style={{ display: 'none' }} onChange={handleBulkFileChange} accept=".xlsx, .xls" />
                </div>
            </div>

            <div className="search_container">
                <img src={searchIcon} alt="검색 아이콘" className="search_icon_img" />
                <input
                    type="text" className="search_input" placeholder="검색어를 입력해주세요." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
            </div>

            <div className="year_tabs" role="tablist">
                {YEAR_TABS.map((year) => (
                    <button
                        key={year}
                        type="button"
                        role="tab"
                        aria-selected={selectedYear === year}
                        className={`year_tab ${selectedYear === year ? 'active' : ''}`}
                        onClick={() => { setSelectedYear(year); setForm(emptyForm); }}
                    >
                        {year}
                    </button>
                ))}
            </div>

            <div className="table_container">
                <table className="course_table">
                    <thead>
                        <tr>
                            <th style={{ width: '5%' }}>#</th>
                            <th style={{ width: '11%', cursor: 'pointer' }} onClick={() => handleSort('semester')}>
                                학기 {sortConfig.key === 'semester' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                            </th>
                            <th style={{ width: '14%', cursor: 'pointer' }} onClick={() => handleSort('major')}>
                                전공 {sortConfig.key === 'major' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                            </th>
                            <th style={{ width: '6%', cursor: 'pointer' }} onClick={() => handleSort('grade')}>
                                학년 {sortConfig.key === 'grade' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                            </th>
                            <th style={{ width: '10%', cursor: 'pointer' }} onClick={() => handleSort('code')}>
                                과목코드 {sortConfig.key === 'code' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                            </th>
                            <th style={{ cursor: 'pointer' }} onClick={() => handleSort('name')}>
                                과목명 {sortConfig.key === 'name' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                            </th>
                            <th style={{ width: '7%', cursor: 'pointer' }} onClick={() => handleSort('credit')}>
                                학점 {sortConfig.key === 'credit' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                            </th>
                            <th style={{ width: '8%', cursor: 'pointer' }} onClick={() => handleSort('category')}>
                                교과구분 {sortConfig.key === 'category' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredList.length > 0 ? (
                            sortedList.map(({ key, curriculum: c, course, category }, index) => (
                                <tr key={key}>
                                    <td className="col_id">{String(index + 1).padStart(3, '0')}</td>
                                    <td>{semesterText(c.semester)}</td>
                                    <td>{c.major?.major_name || '-'}</td>
                                    <td>{c.grade}학년</td>
                                    <td>{course?.course_code || '-'}</td>
                                    <td className="col_name course_name_cell" title={course?.course_name}>{course?.course_name || '연결된 과목 없음'}</td>
                                    <td>{course ? `${course.credit}-${course.lecture}-${course.practice}` : '-'}</td>
                                    <td>{CATEGORY_LABEL[category] || '-'}</td>
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td colSpan="8" className="no_data">등록된 커리큘럼이 없습니다.</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {panelOpen && <div className="panel_overlay" onClick={() => setPanelOpen(false)} />}
            <aside className={`side_panel ${panelOpen ? 'open' : ''}`} aria-hidden={!panelOpen}>
                <div className="panel_header">
                    <h2>커리큘럼 등록</h2>
                    <button type="button" className="panel_close" onClick={() => setPanelOpen(false)} aria-label="닫기">×</button>
                </div>
                <form onSubmit={handleSubmit} className="panel_form">
                    <label>학기
                        <select value={form.semester_id} onChange={(e) => setForm({ ...form, semester_id: e.target.value })}>
                            <option value="">선택</option>
                            {yearSemesters.map((s) => (
                                <option key={s.id} value={s.id}>{semesterText(s)}</option>
                            ))}
                        </select>
                    </label>
                    <label>전공
                        <select value={form.major_id} onChange={(e) => setForm({ ...form, major_id: e.target.value })}>
                            <option value="">선택</option>
                            {majors.map((m) => (
                                <option key={m.id} value={m.id}>{m.major_name}</option>
                            ))}
                        </select>
                    </label>
                    <label>학년
                        <input type="number" min="1" value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })} />
                    </label>
                    <label>과목명
                        <input value={form.course_name} onChange={(e) => setForm({ ...form, course_name: e.target.value })} />
                    </label>
                    <label>과목코드
                        <input placeholder="예: COMP0206" value={form.course_code} onChange={(e) => setForm({ ...form, course_code: e.target.value })} />
                    </label>
                    <label>교과구분
                        <select value={form.course_category} onChange={(e) => setForm({ ...form, course_category: e.target.value })}>
                            <option value="">선택</option>
                            {Object.entries(CATEGORY_LABEL).map(([value, label]) => (
                                <option key={value} value={value}>{label}</option>
                            ))}
                        </select>
                    </label>
                    <div className="panel_credit_row">
                        <label>학점
                            <input type="number" min="0" value={form.credit} onChange={(e) => setForm({ ...form, credit: e.target.value })} />
                        </label>
                        <label>이론
                            <input type="number" min="0" value={form.lecture} onChange={(e) => setForm({ ...form, lecture: e.target.value })} />
                        </label>
                        <label>실습
                            <input type="number" min="0" value={form.practice} onChange={(e) => setForm({ ...form, practice: e.target.value })} />
                        </label>
                    </div>
                    <button type="submit" className="btn">등록</button>
                </form>
            </aside>
        </div>
    );
}
