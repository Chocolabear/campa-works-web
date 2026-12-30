import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import './Master_Course.css';
import * as XLSX from 'xlsx';
import axios from 'axios';
import downloadIcon from '../../../assets/icons/down.png';
import searchIcon from '../../../assets/icons/sear.png';
import { latestActiveSemester, SEMESTER_LABELS, sortSemestersNewestFirst } from '../../../utils/semester';

const offeredYear = (curriculum) => curriculum.semester.year + curriculum.grade - 1;

const countSections = (sections) => {
    const counts = {};
    sections.forEach((section) => {
        const id = section.course_curriculum?.master_course_id?.id;
        const curriculum = section.course_curriculum?.curriculum;
        if (id == null || !curriculum?.semester) return;
        const key = `${offeredYear(curriculum)}-${curriculum.semester.semester_}`;
        counts[id] ||= {};
        counts[id][key] = (counts[id][key] || 0) + 1;
    });
    return counts;
};
const CATEGORY_LABEL = {
    MAJOR_REQUIRED: '전공필수', MAJOR_ELECTIVE: '전공', GENERAL_ELECTIVE: '교양',
    TEACHER_EDUCATION: '교직', FREE_ELECTIVE: '일반선택',
};
const CATEGORY_ORDER = Object.keys(CATEGORY_LABEL);
const SEMESTER_LABEL = SEMESTER_LABELS;

export default function Course() {
  const [searchTerm, setSearchTerm] = useState('');
  const [courseList, setCourseList] = useState([]);
  const [loading, setLoading] = useState(true);
  const fileInputRef = useRef(null);
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
  const [activeSemesters, setActiveSemesters] = useState([]);
  const [selectedSemesterId, setSelectedSemesterId] = useState(null);
  const [selectedCourseId, setSelectedCourseId] = useState(null);
  const [semesterMap, setSemesterMap] = useState({});
  const [sectionCount, setSectionCount] = useState({});
  const [creatingSections, setCreatingSections] = useState(false);
  const [majorMap, setMajorMap] = useState({});
  const tableRef = useRef(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerBusy, setRegisterBusy] = useState(false);
  const [registerError, setRegisterError] = useState('');
  const [registerCurriculums, setRegisterCurriculums] = useState([]);
  const [createdMaster, setCreatedMaster] = useState(null);
  const [selectedMajorCode, setSelectedMajorCode] = useState('');
  const [courseForm, setCourseForm] = useState({
    course_code: '',
    course_name: '',
    course_en_name: '',
    credit: '3',
    lecture: '3',
    practice: '0',
    course_type: 'UNDERGRADUATE',
    is_core: false,
    curriculum_id: '',
    course_category: 'MAJOR_ELECTIVE',
  });
  const currentSemester = activeSemesters.find((semester) => semester.id === selectedSemesterId) || latestActiveSemester(activeSemesters);
  const activeSemester = currentSemester?.semester_ || 'FIRST';
  const selectedYear = currentSemester?.year;

  useLayoutEffect(() => {
    const table = tableRef.current;
    if (!table) return;

    let active = true;
    let width = table.getBoundingClientRect().width;

    const updateRowHeight = () => {
      if (!active) return;

      table.style.setProperty('--course-row-height', 'auto');

      const rows = Array.from(table.querySelectorAll('tbody tr'));
      const maxHeight = Math.ceil(
        Math.max(0, ...rows.map((row) => row.getBoundingClientRect().height)),
      );

      if (maxHeight > 0) {
        table.style.setProperty('--course-row-height', maxHeight + 'px');
      }
    };

    updateRowHeight();

    const observer = new ResizeObserver(() => {
      const nextWidth = table.getBoundingClientRect().width;

      if (nextWidth !== width) {
        width = nextWidth;
        updateRowHeight();
      }
    });

    observer.observe(table);
    document.fonts.ready.then(updateRowHeight);

    return () => {
      active = false;
      observer.disconnect();
    };
  }, [
    loading,
    courseList,
    semesterMap,
    sectionCount,
    majorMap,
    activeSemester,
    selectedYear,
    searchTerm,
    selectedMajorCode,
    sortConfig,
  ]);

  const handleSort = (key) => {
    setSortConfig((prev) => ({key, direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'}));
  };

  useEffect(() => {
    const fetchCourses = async () => {
        try {
                const [courseRes, ccRes, sectionRes, semesterRes] = await Promise.all([
                    axios.get('/api/master-courses'),
                    axios.get('/api/course-curriculums'),
                    axios.get('/api/courses'),
                    axios.get('/api/semesters', { params: { semester_status: 'ACTIVE' } }),
                ]);
                const map = {};
                const majors = {};
                ccRes.data.forEach((cc) => {
                    const id = cc.master_course_id?.id;
                    const curriculum = cc.curriculum;
                    if (id == null || !curriculum?.semester) return;
                    const key = `${offeredYear(curriculum)}-${curriculum.semester.semester_}`;
                    map[id] ||= [];
                    if (!map[id].includes(key)) map[id].push(key);
                    const majorName = curriculum.major?.major_name;
                    const majorCode = curriculum.major?.major_code;
                    if (!majorName) return;
                    majors[id] ||= {};
                    majors[id][key] ||= [];
                    const sameName = majors[id][key].find((m) => m.name === majorName);
                    if (!sameName) {
                        majors[id][key].push({ name: majorName, codes: [majorCode], category: cc.course_category, grade: curriculum.grade, ccId: cc.id });
                    } else if (!sameName.codes.includes(majorCode)) {
                        sameName.codes.push(majorCode);
                    }
                });
                setCourseList(courseRes.data);
                setSemesterMap(map);
                setSectionCount(countSections(sectionRes.data));
                setMajorMap(majors);
                const active = sortSemestersNewestFirst(semesterRes.data.filter((semester) => semester.semester_status === 'ACTIVE'));
                setActiveSemesters(active);
                setSelectedSemesterId(latestActiveSemester(active)?.id ?? null);
            } catch (error) {
                console.error('Error fetching courses:', error);
            } finally {
                setLoading(false);
            }
        };
        fetchCourses();
    }, []);


    const tabKey = currentSemester ? `${selectedYear}-${activeSemester}` : '';

    const semesterText = `${selectedYear}년 ${SEMESTER_LABEL[activeSemester]}`;
    const existingCourseCount = Object.values(sectionCount).reduce((sum, counts) => sum + (counts[tabKey] || 0), 0);

    const handleAutoCreateCourses = async () => {
        if (!currentSemester) return alert('활성 상태인 학기가 없습니다.');
        if (existingCourseCount > 0) return alert(`${semesterText}에 이미 강의 ${existingCourseCount}개가 있습니다.`);
        if (!window.confirm(`${semesterText} 커리큘럼으로 강의를 자동 생성할까요?`)) return;

        setCreatingSections(true);
        try {
            const { data } = await axios.post(`/api/courses/auto/${currentSemester.id}`);
            alert(`강의 ${data.length}개를 생성했습니다.`);
        } catch (error) {
            alert('강의 자동 생성 실패\n' + (error.response?.data?.message || error.message));
        }
        try {
            const refreshed = await axios.get('/api/courses');
            setSectionCount(countSections(refreshed.data));
        } catch (error) {
            console.error('Error refreshing sections:', error);
        }
        setCreatingSections(false);
    };

    const majorOptions = {};
    Object.values(majorMap).forEach((byKey) => {
        (byKey[tabKey] || []).forEach((entry) => {
            entry.codes.forEach((code) => {
                majorOptions[code] = entry.name;
            });
        });
    });
    const sortedMajorOptions = Object.entries(majorOptions)
        .sort((a, b) => a[1].localeCompare(b[1], 'ko') || a[0].localeCompare(b[0]));

    const inSelectedMajor = (course) => {
        if (!selectedMajorCode)
          return true;
        const entries = majorMap[course.id]?.[tabKey] || [];
        return entries.some((entry) => entry.codes.includes(selectedMajorCode));
    };

    const matchesSearch = (course) => {
        const term = searchTerm.trim().toLowerCase();
        if (!term) return true;
        if (term === '학부') return course.course_type === 'UNDERGRADUATE';
        if (term === '대학원') return course.course_type === 'GRADUATE';
        const entries = majorMap[course.id]?.[tabKey] || [];
        const fields = [
            course.course_name,
            course.course_code,
            course.course_en_name,
            ...entries.map((entry) => entry.name),
            ...entries.flatMap((entry) => entry.codes),
            ...entries.map((entry) => CATEGORY_LABEL[entry.category]),
        ];
        return fields.some((field) => field?.toLowerCase().includes(term));
    };

    const filteredCourses = courseList.filter(
        (course) =>
            semesterMap[course.id]?.includes(tabKey) &&
            inSelectedMajor(course) &&
            matchesSearch(course));

    const majorEntries = (course) => [...(majorMap[course.id]?.[tabKey] || [])].sort((x, y) => x.grade - y.grade || x.name.localeCompare(y.name, 'ko'));
    const majorText = (course) => {
        const names = majorEntries(course).map((m) => m.name);
        return names.length > 1 ? `${names[0]} 외 ${names.length - 1}` : names[0] || '';
    };
    
    const categoryText = (course) => [...new Set(majorEntries(course).map((m) => m.category))]
        .sort((x, y) => CATEGORY_ORDER.indexOf(x) - CATEGORY_ORDER.indexOf(y))
        .map((c) => CATEGORY_LABEL[c] || c)
        .join(', ');

    const categoryRank = (course) => {
        const ranks = majorEntries(course).map((m) => CATEGORY_ORDER.indexOf(m.category));
        return ranks.length ? Math.min(...ranks) : CATEGORY_ORDER.length;
    };

    const gradeText = (course) => [...new Set(majorEntries(course).map((m) => m.grade))].join(', ');
    const minGrade = (course) => {
        const grades = majorEntries(course).map((m) => m.grade);
        return grades.length ? Math.min(...grades) : 99;
    };

    const selectedCourse = courseList.find((c) => c.id === selectedCourseId);

    const sortedCourses = [...filteredCourses].sort((a, b) => {
        if (!sortConfig.key) {
            return minGrade(a) - minGrade(b) ||
                (a.course_name || '').localeCompare(b.course_name || '', 'ko') ||
                categoryRank(a) - categoryRank(b);
        }

        const sortValue = (course) => {
            if (sortConfig.key === 'section') return sectionCount[course.id]?.[tabKey] || 0;
            if (sortConfig.key === 'major') return majorEntries(course).map((m) => m.name).join(', ');
            if (sortConfig.key === 'category') return categoryRank(course);
            if (sortConfig.key === 'grade') return minGrade(course);
            return course[sortConfig.key] ?? '';
        };
        const aValue = sortValue(a);
        const bValue = sortValue(b);

        if (typeof aValue === 'boolean')
            return sortConfig.direction === 'asc' ? (aValue === bValue ? 0 : aValue ? -1 : 1) : (aValue === bValue ? 0 : aValue ? 1 : -1);
        if (typeof aValue === 'number' && typeof bValue === 'number')
            return sortConfig.direction === 'asc' ? aValue - bValue : bValue - aValue;
        return sortConfig.direction === 'asc' ? String(aValue).localeCompare(String(bValue), 'ko') : String(bValue).localeCompare(String(aValue), 'ko');
    });

    const handleDownloadTemplate = () => {
        const templateData = [
            {
                '과목코드': '예시 과목코드',
                '과목명': '예시 과목명',
                '영문과목명':'예시 영문과목명',
                '학점': '예시 학점',
                '이론': '예시 이론',
                '실습': '예시 실습',
                '학부/대학원': '학부 or 대학원',
                'is_core': 'Y or '
            }
        ];

        const worksheet = XLSX.utils.json_to_sheet(templateData);
        worksheet['!cols'] = [{ wch: 15 }, { wch: 20 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 15 }];
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, '과목등록양식');
        XLSX.writeFile(workbook, '과목_등록_기본_양식.xlsx');
    };

    const handleBulkInsertClick = () => {
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();

        reader.onload = async (event) => {
            try {
                const data = new Uint8Array(event.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const firstSheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[firstSheetName];
                const rawJsonData = XLSX.utils.sheet_to_json(worksheet);

                const jsonData = rawJsonData.filter((row) => 
                    !(
                        row['과목코드'] === '예시 과목코드' && 
                        row['과목명'] === '예시 과목명' && 
                        row['영문과목명'] === '예시 영문과목명' &&
                        row['학점'] === '예시 학점' && 
                        row['이론'] === '예시 이론' && 
                        row['실습'] === '예시 실습' && 
                        row['학부/대학원'] === '학부 or 대학원' &&
                        row['is_core'] === 'Y or '
                    )
                );
                if (jsonData.length === 0) {
                    alert('엑셀 파일이 비어있습니다. 확인 후 다시 시도해주세요.');
                    return;
                }

                const errors = [];
                const isEmpty = (val) => val === undefined || val === null || String(val).trim() === '';
                for (let i = 0; i < jsonData.length; i++){
                    const row = jsonData[i];
                    const rownum = i + 2;
                    if (isEmpty(row['과목코드']))
                        errors.push("엑셀 "+ rownum +"행 과목코드");
                    if (isEmpty(row['과목명']))
                        errors.push("엑셀 "+ rownum +"행 과목명");
                    if (isEmpty(row['학점']))
                        errors.push("엑셀 "+ rownum +"행 학점");
                    if (isEmpty(row['이론']))
                        errors.push("엑셀 "+ rownum +"행 이론");
                    if (isEmpty(row['실습']))
                        errors.push("엑셀 "+ rownum +"행 실습");
                }

                if (errors.length > 0)
                    {
                        alert("다음 항목의 값들이 비어있습니다. 채워주세요.\n- " + errors.join("\n- "));
                        return;
                    }

                const trans = jsonData.map((row) => {
                    const rawType = row['학부/대학원'] || '';
                    const courseType = rawType.includes('대학원') ? 'GRADUATE' : 'UNDERGRADUATE';
                    const isCoreValue = String(row['is_core'] || '').trim().toUpperCase() === 'Y';

                    return axios.post('/api/master-courses', {
                        course_code: String(row['과목코드']).trim(),
                        course_name: String(row['과목명'] || ''),
                        course_en_name: String(row['과목영문명'] || ''),
                        credit: Number(row['학점']) || 0,
                        lecture: Number(row['이론']) || 0,
                        practice: Number(row['실습']) || 0,
                        course_status: 'ACTIVE',
                        course_type: courseType,
                        is_core: isCoreValue,
                    })
                });

                const results = await Promise.allSettled(trans);

                let successCount = 0;
                let duplicateCount = 0;
                const failures = [];

                results.forEach((result, index) => {
                    if (result.status === 'fulfilled') {
                        successCount += 1;
                        return;
                    }

                    const error = result.reason;

                    if (error.response?.status === 409) {
                        duplicateCount += 1;
                        return;
                    }

                    failures.push(
                        (index + 2) + '행: ' +
                        (error.response?.data?.message || error.message),
                    );
                });

                let refreshError = '';

                try {
                    const refreshed = await axios.get('/api/master-courses');
                    setCourseList(refreshed.data);
                } catch (error) {
                    refreshError =
                        '\n목록 갱신에 실패했습니다. 새로고침해주세요.\n' +
                        (error.response?.data?.message || error.message);
                }

                let message =
                    '등록 성공 ' + successCount + '건\n' +
                    '이미 등록됨 ' + duplicateCount + '건\n' +
                    '등록 실패 ' + failures.length + '건';

                if (failures.length > 0) {
                    message += '\n\n' + failures.join('\n');
                }

                alert(message + refreshError);
            } catch (error) {
                console.error('엑셀 등록 실패:', error);
                alert('엑셀 등록 실패 ' + (error.response?.data?.detail || '통신 오류'));
            }
        };
        reader.readAsArrayBuffer(file);
        e.target.value = '';
    };

    if (loading) 
        {
            return <div className="Container">로딩 중...</div>;
        }

    const openCourseRegister = async () => {
    setSelectedCourseId(null);
    setRegisterOpen(true);
    setRegisterError('');
    setRegisterBusy(true);

    try {
      const { data } = await axios.get('/api/curriculums');
      setRegisterCurriculums(data);
    } catch (error) {
      setRegisterError(
        '교육과정 조회 실패: ' +
        (error.response?.data?.message || error.message),
      );
    } finally {
      setRegisterBusy(false);
    }
  };

  const changeCourseForm = (event) => {
    const { name, value, type, checked } = event.target;

    setCourseForm((previous) => ({
      ...previous,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const submitCourseRegister = async (event) => {
    event.preventDefault();
    if (registerBusy) return;

    const curriculum = registerCurriculums.find(
      (item) => item.id === Number(courseForm.curriculum_id),
    );

    if (
      !curriculum ||
      !currentSemester ||
      offeredYear(curriculum) !== selectedYear ||
      curriculum.semester.semester_ !== activeSemester
    ) {
      setRegisterError('현재 학기에 해당하는 교육과정을 선택해주세요.');
      return;
    }

    const credit = Number(courseForm.credit);
    const lecture = Number(courseForm.lecture);
    const practice = Number(courseForm.practice);

    if (
      [credit, lecture, practice].some(
        (value) => !Number.isInteger(value) || value < 0 || value > 2147483647,
      )
    ) {
      setRegisterError('학점, 이론, 실습은 0 이상의 정수로 입력해주세요.');
      return;
    }

    if (!courseForm.course_code.trim() || !courseForm.course_name.trim()) {
      setRegisterError('과목코드와 과목명을 입력해주세요.');
      return;
    }

    setRegisterBusy(true);
    setRegisterError('');

    try {
      let master = createdMaster;

      if (!master) {
        const { data } = await axios.post('/api/master-courses', {
          course_code: courseForm.course_code.trim(),
          course_name: courseForm.course_name.trim(),
          course_en_name: courseForm.course_en_name.trim(),
          credit,
          lecture,
          practice,
          course_type: courseForm.course_type,
          is_core: courseForm.is_core,
          course_status: 'ACTIVE',
        });

        master = data;
        setCreatedMaster(data);
        setCourseList((previous) => [...previous, data]);
      }

      let connection;

      try {
        const { data } = await axios.post('/api/course-curriculums', {
          master_course_id: master.id,
          curriculum_id: curriculum.id,
          course_category: courseForm.course_category,
        });
        connection = data;
      } catch (error) {
        if (error.response?.status !== 409) throw error;

        const { data } = await axios.get('/api/course-curriculums', {
          params: {
            master_course_id: master.id,
            curriculum_id: curriculum.id,
          },
        });

        connection = data.find(
          (item) =>
            item.master_course_id.id === master.id &&
            item.curriculum.id === curriculum.id,
        );

        if (!connection) throw error;
      }

      const key = selectedYear + '-' + activeSemester;

      setSemesterMap((previous) => ({
        ...previous,
        [master.id]: [...new Set([...(previous[master.id] || []), key])],
      }));

      setMajorMap((previous) => {
        const entries = previous[master.id]?.[key] || [];

        return {
          ...previous,
          [master.id]: {
            ...previous[master.id],
            [key]: [
              ...entries.filter((item) => item.ccId !== connection.id),
              {
                name: curriculum.major.major_name,
                codes: [curriculum.major.major_code],
                grade: curriculum.grade,
                category: connection.course_category,
                ccId: connection.id,
              },
            ],
          },
        };
      });

      setRegisterOpen(false);
      setCreatedMaster(null);
      setCourseForm({
        course_code: '',
        course_name: '',
        course_en_name: '',
        credit: '3',
        lecture: '3',
        practice: '0',
        course_type: 'UNDERGRADUATE',
        is_core: false,
        curriculum_id: '',
        course_category: 'MAJOR_ELECTIVE',
      });

      alert('과목을 등록했습니다. 분반은 강의 자동 생성 버튼으로 추가해주세요.');
    } catch (error) {
      setRegisterError(
        '등록 실패: ' +
        (error.response?.data?.message || error.message),
      );
    } finally {
      setRegisterBusy(false);
    }
  }

    return (
        <div className="Container">
            <input type="file" ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} accept=".xlsx, .xls" />
            <div className="Header">
                <div>
                    <h1 className="page_title">과목 관리</h1>
                    <p className="page_subtitle">학기별 개설 과목의 상세 정보를 설정하고 관리하는 페이지입니다.</p>
                </div>

                <div className="button_group">
                    <button className="btn" onClick={handleDownloadTemplate}>
                        <img src={downloadIcon} alt="다운로드 아이콘" className="btn_icon_img" />
                        기본 양식 다운로드
                    </button>
                    <button type="button" className="btn" onClick={handleBulkInsertClick}>
                        <span className="btn_icon">+</span>
                        과목 다중 등록
                    </button>
                    <button type="button" className="btn" onClick={openCourseRegister}>
                        <span className="btn_icon">+</span>
                        과목 등록
                    </button>
                </div>
            </div>

            <div className="search_container">
                <img src={searchIcon} alt="검색 아이콘" className="search_icon_img" />
                <input 
                    type="text" className="search_input" placeholder="검색어를 입력해주세요" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}/>
            </div>

            <div className="tab_row master_tab_row">
                <label className="master-semester-picker">
                    조회 학기
                    <select
                        value={currentSemester?.id ?? ''}
                        disabled={activeSemesters.length === 0 || creatingSections}
                        onChange={(event) => {
                            setSelectedSemesterId(Number(event.target.value));
                            setSelectedMajorCode('');
                            setSelectedCourseId(null);
                        }}
                    >
                        {activeSemesters.length === 0 ? (
                            <option value="">활성 학기 없음</option>
                        ) : activeSemesters.map((semester) => (
                            <option key={semester.id} value={semester.id}>
                                {semester.year}년 {SEMESTER_LABEL[semester.semester_] || semester.semester_}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="master-semester-picker">
                    전공
                    <select
                        value={selectedMajorCode}
                        disabled={sortedMajorOptions.length === 0}
                        onChange={(event) => {
                            setSelectedMajorCode(event.target.value);
                            setSelectedCourseId(null);
                        }}
                    >
                        <option value=""> 전체 </option>
                        {sortedMajorOptions.map(([code, name]) => (
                            <option key={code} value={code}>
                                {name} ({code})
                            </option>
                        ))}
                    </select>
                </label>
                <button
                    type="button"
                    className="section_btn"
                    onClick={handleAutoCreateCourses}
                    disabled={!currentSemester || creatingSections || existingCourseCount > 0}
                    title={existingCourseCount > 0 ? `이미 강의 ${existingCourseCount}개가 있습니다.` : undefined}>
                    {creatingSections ? '강의 생성 중…' : existingCourseCount > 0 ? `강의 생성됨 (${existingCourseCount}개)` : '+ 강의 자동 생성'}
                </button>
            </div>
            {!currentSemester && <p role="status">활성 상태인 학기가 없습니다.</p>}

            <div className="table_container">
                <table ref={tableRef} className="course_table master-course-table">
                <thead>
                    <tr>
                        <th style={{ width: "5%" }}>#</th>
                        <th style={{ width: "19%", cursor: "pointer" }} onClick={() => handleSort('course_name')}>
                            과목명 {sortConfig.key === 'course_name' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                        </th>
                        <th style={{ width: "10%", cursor: "pointer" }} onClick={() => handleSort('course_code')}>
                            과목코드 {sortConfig.key === 'course_code' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                        </th>
                        <th style={{ width: "8%", cursor: "pointer" }} onClick={() => handleSort('grade')}>
                            학년 {sortConfig.key === 'grade' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                        </th>
                        <th style={{ width: "20%", cursor: "pointer" }} onClick={() => handleSort('major')}>
                            전공 {sortConfig.key === 'major' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                        </th>
                        <th style={{ width: "5%", cursor: "pointer" }} onClick={() => handleSort('section')}>
                            분반 {sortConfig.key === 'section' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                        </th>
                        <th style={{ width: "8%", cursor: "pointer" }} onClick={() => handleSort('credit')}>
                            학점 {sortConfig.key === 'credit' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                        </th>
                        <th style={{ width: "10%", cursor: "pointer", whiteSpace: "nowrap" }} onClick={() => handleSort('course_type')}>
                            학부/대학원 {sortConfig.key === 'course_type' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                        </th>
                        <th style={{ width: "10%", cursor: "pointer" }} onClick={() => handleSort('category')}>
                            교과구분 {sortConfig.key === 'category' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {sortedCourses.map((course, index) => (
                        <tr
                            key={course.id || index}
                            className={`clickable_row ${selectedCourseId === course.id ? 'selected' : ''}`}
                            onClick={() => setSelectedCourseId(course.id)}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedCourseId(course.id); } }}
                            tabIndex={0}
                        >
                            <td className="col_id">{String(index + 1).padStart(3, '0')}</td>
                            <td className="col_name">{course.course_name}</td>
                            <td className="bcourse_code">{course.course_code || '-'}</td>
                            <td>{gradeText(course) || '-'}</td>
                            <td className="major_cell">{majorText(course) || '-'}</td>
                            <td className={sectionCount[course.id]?.[tabKey] ? '' : 'no_section'}>{sectionCount[course.id]?.[tabKey] || 0}</td>
                            <td>{`${course.credit ?? 0}-${course.lecture ?? 0}-${course.practice ?? 0}`}</td>
                            <td>{course.course_type === 'GRADUATE' ? '대학원' : course.course_type === 'UNDERGRADUATE' ? '학부' : '-'}</td>
                            <td className="major_cell">{categoryText(course) || '-'}</td>
                        </tr>
                    ))}
                </tbody>
                </table>
            </div>

            {selectedCourse && <div className="panel_overlay" onClick={() => setSelectedCourseId(null)} />}
            <aside className={`side_panel ${selectedCourse ? 'open' : ''}`} aria-hidden={!selectedCourse}>
                {selectedCourse && (
                    <>
                        <div className="panel_header">
                            <div>
                                <h2>{selectedCourse.course_name}</h2>
                                <p className="panel_subtitle">
                                    {selectedCourse.course_code} · {selectedCourse.credit}-{selectedCourse.lecture}-{selectedCourse.practice}
                                </p>
                                <p className="panel_subtitle">
                                    {selectedYear}년 {SEMESTER_LABEL[activeSemester]} · 분반 {sectionCount[selectedCourse.id]?.[tabKey] || 0}개
                                </p>
                            </div>
                            <button type="button" className="panel_close" onClick={() => setSelectedCourseId(null)} aria-label="닫기">×</button>
                        </div>
                        <table className="detail_table">
                            <thead>
                                <tr>
                                    <th>전공</th>
                                    <th>학년</th>
                                    <th>교과구분</th>
                                </tr>
                            </thead>
                            <tbody>
                                {majorEntries(selectedCourse).map((m) => (
                                    <tr key={m.name}>
                                        <td>{m.name}</td>
                                        <td>{m.grade}</td>
                                        <td className={m.category === 'MAJOR_REQUIRED' ? 'required_cell' : ''}>{CATEGORY_LABEL[m.category] || m.category}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </>
                )}
            </aside>

                        {registerOpen && (
              <>
                <div
                  className="registration-overlay"
                  onClick={() => {
                    if (!registerBusy) setRegisterOpen(false);
                  }}
                />

                <aside
                  className="registration-panel"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="course-register-title"
                >
                  <div className="registration-header">
                    <h2 id="course-register-title">과목 등록</h2>
                    <button
                      type="button"
                      className="registration-close"
                      onClick={() => setRegisterOpen(false)}
                      disabled={registerBusy}
                      aria-label="닫기"
                    >
                      ×
                    </button>
                  </div>

                  <form className="registration-form" onSubmit={submitCourseRegister}>
                    <fieldset disabled={registerBusy || createdMaster !== null}>
                      <label>
                        과목코드
                        <input
                          name="course_code"
                          value={courseForm.course_code}
                          onChange={changeCourseForm}
                          required
                        />
                      </label>

                      <label>
                        과목명
                        <input
                          name="course_name"
                          value={courseForm.course_name}
                          onChange={changeCourseForm}
                          required
                        />
                      </label>

                      <label>
                        영문 과목명
                        <input
                          name="course_en_name"
                          value={courseForm.course_en_name}
                          onChange={changeCourseForm}
                        />
                      </label>

                      <div className="registration-numbers">
                        {[
                          ['credit', '학점'],
                          ['lecture', '이론'],
                          ['practice', '실습'],
                        ].map(([name, label]) => (
                          <label key={name}>
                            {label}
                            <input
                              type="number"
                              name={name}
                              min="0"
                              max="2147483647"
                              step="1"
                              value={courseForm[name]}
                              onChange={changeCourseForm}
                              required
                            />
                          </label>
                        ))}
                      </div>

                      <label>
                        학부 / 대학원
                        <select
                          name="course_type"
                          value={courseForm.course_type}
                          onChange={changeCourseForm}>
                          <option value="UNDERGRADUATE">학부</option>
                          <option value="GRADUATE">대학원</option>
                        </select>
                      </label>

                      <label className="registration-checkbox">
                        <input
                          type="checkbox"
                          name="is_core"
                          checked={courseForm.is_core}
                          onChange={changeCourseForm}
                        />
                        코어 과목
                      </label>
                    </fieldset>

                    {createdMaster && (
                      <p>과목 정보는 저장됐습니다. 교육과정 연결을 완료해주세요.</p>
                    )}

                    <fieldset disabled={registerBusy}>
                      <label>
                        교육과정
                        <select
                          name="curriculum_id"
                          value={courseForm.curriculum_id}
                          onChange={changeCourseForm}
                          required
                        >
                          <option value="">교육과정 선택</option>
                          {registerCurriculums
                            .filter(
                              (item) =>
                                currentSemester && offeredYear(item) === selectedYear &&
                                item.semester.semester_ === activeSemester,
                            )
                            .map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.semester.year}년 교육과정 /{' '}
                                {item.major.major_name} / {item.grade}학년
                              </option>
                            ))}
                        </select>
                      </label>

                      <label>
                        이수구분
                        <select
                          name="course_category"
                          value={courseForm.course_category}
                          onChange={changeCourseForm}
                        >
                          <option value="MAJOR_REQUIRED">전공필수</option>
                          <option value="MAJOR_ELECTIVE">전공선택</option>
                          <option value="GENERAL_ELECTIVE">교양</option>
                          <option value="FREE_ELECTIVE">자유선택</option>
                          <option value="TEACHER_EDUCATION">교직</option>
                        </select>
                      </label>
                    </fieldset>

                    {registerError && <p role="alert">{registerError}</p>}

                    <button type="submit" className="btn" disabled={registerBusy}>
                      {registerBusy ? '처리 중…' : createdMaster ? '교육과정 연결' : '등록'}
                    </button>
                  </form>
                </aside>
              </>
            )}
        </div>
    );
}
