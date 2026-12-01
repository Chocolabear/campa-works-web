import { useEffect, useState } from 'react';
import axios from 'axios';
import { latestActiveSemester, SEMESTER_LABELS, sortSemestersNewestFirst } from '../../../utils/semester';
import searchIcon from '../../../assets/icons/sear.png';
import './CoursePreference.css';

function errorMessage(error) {
  const body = error.response?.data;
  if (typeof body === 'string' && body) return body;
  return body?.message || error.message || '요청에 실패했습니다.';
}

function toPreferenceCourse(course) {
  const link = course.course_curriculum;
  const master = link.master_course_id;

  return {
    ...master,
    id: course.id,
    master_course_id: master.id,
    grade: link.curriculum.grade,
    course_category: link.course_category,
    semester_id: link.curriculum.semester.id,
    offered_year: link.curriculum.semester.year + link.curriculum.grade - 1,
    offered_semester: link.curriculum.semester.semester_,
    section_number: course.section_number,
    major_name: link.curriculum.major.major_name,
  };
}

function isOffered(course, semester) {
  return (
    course.offered_year === semester.year &&
    course.offered_semester === semester.semester_
  );
}

export default function CoursePreference() {
  const professorId = Number(sessionStorage.getItem('professorId'));
  const [allCourses, setAllCourses] = useState([]);
  const [bookmarks, setBookmarks] = useState([]);
  const [pools, setPools] = useState([]);
  const [quotas, setQuotas] = useState([]);
  const [quotaInputs, setQuotaInputs] = useState({});
  const [quotaModalOpen, setQuotaModalOpen] = useState(false);
  const [quotaError, setQuotaError] = useState('');
  const [rankedBySemester, setRankedBySemester] = useState({});
  const [activeSemesters, setActiveSemesters] = useState([]);
  const [selectedSemesterId, setSelectedSemesterId] = useState(null);
  const [viewMode, setViewMode] = useState('TERM');
  const [semesterError, setSemesterError] = useState('');
  const [search, setSearch] = useState('');
  const [{ sortBy, descending }, setSort] = useState({ sortBy: 'grade', descending: false });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const activeSemester = activeSemesters.find((row) => row.id === selectedSemesterId) || latestActiveSemester(activeSemesters);
  const semesterId = activeSemester?.id ?? null;
  const preferenceKey = activeSemester ? `${activeSemester.year}-${activeSemester.semester_}` : '';

  useEffect(() => {
    if (!professorId) return;

    const controller = new AbortController();

    async function load() {
      try {
        const [bookmarkRes, semesterRes, poolRes, quotaRes] = await Promise.all([
          axios.get('/api/course-preference-bookmarks', {
            params: { professor_id: professorId },
            signal: controller.signal,
          }),
          axios.get('/api/semesters', {
            signal: controller.signal,
          }),
          axios.get('/api/course-pools', {
            signal: controller.signal,
          }),
          axios.get('/api/professor-quotas', {
            signal: controller.signal,
          }),
        ]);

        if (controller.signal.aborted) return;

        setBookmarks(bookmarkRes.data);
        setPools(
          poolRes.data.filter((row) => row.professor.id === professorId),
        );
        const myQuotas = quotaRes.data.filter(
          (row) => row.professor.id === professorId,
        );

        setQuotas(myQuotas);

        const active = sortSemestersNewestFirst(
          semesterRes.data.filter((row) => row.semester_status === 'ACTIVE'),
        );
        setActiveSemesters(active);
        const activeSemester = latestActiveSemester(active);

        if (!activeSemester) {
          setSemesterError('활성 학기가 없어 제출할 수 없습니다.');
          return;
        }

        const activeYears = new Set(active.map((row) => row.year));
        const yearSemesters = semesterRes.data.filter(
          (row) =>
            activeYears.has(row.year) && SEMESTER_LABELS[row.semester_],
        );

        const offeredRes = await Promise.all(
          yearSemesters.map((row) =>
            axios.get('/api/courses/offered/' + row.id, {
              signal: controller.signal,
            }),
          ),
        );

        if (controller.signal.aborted) return;

        setAllCourses(
          offeredRes.flatMap((res) => res.data).map(toPreferenceCourse),
        );
        try {
          const { data: preferences } = await axios.get('/api/course-preferences', {
            params: {
              professor_id: professorId,
            },
            signal: controller.signal,
          });

          if (controller.signal.aborted) return;

          const savedBySemester = {};

          for (const semester of yearSemesters) {
            const key = `${semester.year}-${semester.semester_}`;
            const term = { year: semester.year, semester_: semester.semester_ };

            savedBySemester[key] = preferences
              .filter(
                (row) =>
                  row.professor.id === professorId &&
                  isOffered(toPreferenceCourse(row.course), term),
              )
              .sort((a, b) => a.priority - b.priority)
              .map((row) => toPreferenceCourse(row.course));
          }

          const inputs = {};

          for (const semester of yearSemesters) {
            const key = `${semester.year}-${semester.semester_}`;
            const quota = myQuotas.find((row) => row.semester.id === semester?.id);

            inputs[key] = {
              value: quota ? String(quota.quota_value) : '',
              type: quota ? quota.quota_type : 'CREDIT',
              unknown: false,
            };
          }

          setQuotaInputs(inputs);
          setRankedBySemester(savedBySemester);
        } catch (error) {
          if (!controller.signal.aborted) {
            setSemesterError(
              '제출 정보를 불러오지 못했습니다. ' + errorMessage(error),
            );
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(
            '과목 목록을 불러오지 못했습니다. ' + errorMessage(error),
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    load();

    return () => controller.abort();
  }, [professorId]);

  async function toggleBookmark(course) {
    if (busy) return;

    const existing = bookmarks.find(
      (row) => row.master_course.id === course.master_course_id,
    );

    setBusy(true);
    setMessage('');

    try {
      if (existing) {
        await axios.delete('/api/course-preference-bookmarks/' + existing.id);
        setBookmarks((rows) => rows.filter((row) => row.id !== existing.id));
      } else {
        const { data } = await axios.post('/api/course-preference-bookmarks', {
          professor_id: professorId,
          master_course_id: course.master_course_id,
        });
        setBookmarks((rows) => [...rows, data]);
      }
    } catch (error) {
      setMessage('별표 저장 실패: ' + errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const isYearTab = viewMode === 'YEAR';
  const tabSemester = activeSemester;

  let masterCourses = [];

  if (activeSemester && isYearTab) {
    const seen = new Set();

    for (const course of allCourses) {
      if (course.offered_year !== activeSemester.year) continue;
      if (seen.has(course.master_course_id)) continue;

      seen.add(course.master_course_id);
      masterCourses.push(course);
    }
  } else if (tabSemester) {
    masterCourses = allCourses.filter((course) => isOffered(course, tabSemester));
  }

  const ranked = rankedBySemester[preferenceKey] || [];
  const poolIds = new Set(pools.map((row) => row.master_course.id));

  async function togglePool(course) {
    if (busy) return;

    const existing = pools.find(
      (row) => row.master_course.id === course.master_course_id,
    );

    if (!existing && pools.length >= 5) {
      setMessage('연간 과목풀은 최대 5개까지 선택할 수 있습니다.');
      return;
    }

    setBusy(true);
    setMessage('');

    try {
      if (existing) {
        await axios.delete('/api/course-pools/' + existing.id);
        setPools((rows) => rows.filter((row) => row.id !== existing.id));
      } else {
        const { data } = await axios.post('/api/course-pools', {
          professor_id: professorId,
          master_course_id: course.master_course_id,
        });
        setPools((rows) => [...rows, data]);
      }
    } catch (error) {
      setMessage('과목 풀 저장 실패: ' + errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function changeQuotaInput(field, value) {
    setQuotaError('');

    setQuotaInputs((current) => ({
      ...current,
      [preferenceKey]: {
        ...current[preferenceKey],
        [field]: value,
      },
    }));
  }

  async function saveQuota(input) {
    const semester = activeSemester;

    if (!semester) {
      setMessage('해당 학기 정보가 없습니다. 관리자에게 문의해주세요.');
      return false;
    }

    const existing = quotas.find((row) => row.semester.id === semester.id);

    try {
      if (existing) {
        const { data } = await axios.patch('/api/professor-quotas/' + existing.id, {
          quota_type: input.type,
          quota_value: Number(input.value),
        });
        setQuotas((rows) => rows.map((row) => (row.id === existing.id ? data : row)));
      } else {
        const { data } = await axios.post('/api/professor-quotas', {
          professor_id: professorId,
          semester_id: semester.id,
          quota_type: input.type,
          quota_value: Number(input.value),
        });
        setQuotas((rows) => [...rows, data]);
      }
      return true;
    } catch (error) {
      setMessage('담당 시수 저장 실패: ' + errorMessage(error));
      return false;
    }
  }

  function openSubmitModal() {
    if (!semesterId || !ranked.length || busy) return;

    setQuotaError('');
    setQuotaModalOpen(true);
  }

  async function confirmSubmit() {
    const input = quotaInputs[preferenceKey] || {};

    if (!input.unknown) {
      const value = Number(input.value);

      if (input.value === '' || !Number.isInteger(value) || value < 0) {
        setQuotaError('담당 시수를 0 이상의 정수로 입력하거나, 모름을 선택해주세요.');
        return;
      }
    }

    setQuotaModalOpen(false);

    if (!input.unknown) {
      const saved = await saveQuota(input);
      if (!saved) return;
    }

    await submit();
  }

  function currentQuotaText() {
    if (!activeSemester) return '미입력';

    const semester = activeSemester;
    const quota = quotas.find((row) => row.semester.id === semester?.id);

    if (!quota) return '미입력';
    if (quota.quota_type === 'HOUR') return quota.quota_value + '시간';
    return quota.quota_value + '학점';
  }

  function selectTab(key) {
    setViewMode(key);
    setMessage('');
  }

  function clickCourse(course) {
    if (isYearTab) {
      togglePool(course);
    } else {
      addRank(course);
    }
  }

  function setRanked(update) {
    setRankedBySemester((current) => ({
      ...current,
      [preferenceKey]: update(current[preferenceKey] || []),
    }));
  }

  function addRank(course) {
    setRanked((items) => {
      if (items.length >= 6 || items.some((item) => item.id === course.id)) {
        return items;
      }
      return [...items, course];
    });
    setMessage('');
  }

  function removeRank(courseId) {
    setRanked((items) => items.filter((item) => item.id !== courseId));
    setMessage('');
  }

  async function submit() {
    if (!semesterId || !ranked.length || busy) return;

    setBusy(true);
    setMessage('');
    let added = 0;

    try {
      const { data } = await axios.get('/api/course-preferences', {
        params: { professor_id: professorId },
      });
      const saved = data.filter(
        (row) =>
          row.professor.id === professorId &&
          isOffered(toPreferenceCourse(row.course), tabSemester),
      );

      const changesSavedRank = saved.some(
        (row) => ranked[row.priority - 1]?.id !== row.course.id,
      );

      if (changesSavedRank)
        {
          setMessage('이미 제출한 과목이나 순위는 이 화면에서 변경할 수 없습니다.');
          return;
        }

      const savedPriorities = new Set(saved.map((row) => row.priority));

      for (const [index, course] of ranked.entries())
        {
          const priority = index + 1;
          if (savedPriorities.has(priority)) continue;

          await axios.post('/api/course-preferences', {
            professor_id: professorId,
            course_id: course.id,
            priority,
          });
          added += 1;
        }

      setMessage(added ? '선호도를 제출했습니다.' : '이미 제출한 순위입니다.');
    } catch (error) {
      const prefix = added ? added + '개 저장 후 제출 실패' : '제출 실패';
      setMessage(prefix + ': ' + errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (!professorId) return <p>교수 계정으로 로그인해주세요.</p>;
  if (loading) return <p>과목 정보를 불러오는 중입니다.</p>;
  if (loadError) return <p role="alert">{loadError}</p>;

  const term = search.trim().toLowerCase();
  const categoryOrder = {
    MAJOR_REQUIRED: 1,
    MAJOR_ELECTIVE: 2,
    GENERAL_ELECTIVE: 3,
    FREE_ELECTIVE: 4,
    TEACHER_EDUCATION: 5,
  };

  const sortInfo = new Map();

  for (const course of masterCourses) {
    sortInfo.set(course.id, {
      grade: course.grade,
      category: categoryOrder[course.course_category] ?? Infinity,
    });
  }

  const rankByCourseId = new Map(ranked.map((course, index) => [course.id, index + 1]));
  const starredIds = new Set(bookmarks.map((row) => row.master_course.id));

  const courses = masterCourses.filter((course) =>
    (course.course_code + ' ' + course.course_name).toLowerCase().includes(term),
  ).sort((a, b) => {
    const aStarred = starredIds.has(a.master_course_id);
    const bStarred = starredIds.has(b.master_course_id);

    if (aStarred !== bStarred) return aStarred ? -1 : 1;

    if (!aStarred && sortBy !== 'name')
      {
        const left = (sortBy === 'credit' ? a.credit : sortInfo.get(a.id)?.[sortBy]) ?? Infinity;
        const right = (sortBy === 'credit' ? b.credit : sortInfo.get(b.id)?.[sortBy]) ?? Infinity;
        if (left !== right) {
          if (left === Infinity) return 1;
          if (right === Infinity) return -1;
          return descending ? right - left : left - right;
        }
      }

    const byName = a.course_name.localeCompare(b.course_name, 'ko');
    return (!aStarred && sortBy === 'name' && descending ? -byName : byName) ||
      a.course_code.localeCompare(b.course_code);
  });

  const categoryLabels = {
    1: '전공필수',
    2: '전공선택',
    3: '교양',
    4: '자유선택',
    5: '교직',
  };

  function sortHeader(key, label, title) {
    const active = sortBy === key;
    return (
      <th scope="col" title={title} aria-sort={active ? (descending ? 'descending' : 'ascending') : undefined}>
        <button
          type="button"
          className="course-pref-sort-button"
          onClick={() => setSort((current) => ({
            sortBy: key,
            descending: current.sortBy === key && !current.descending,
          }))}>
          {label} <span aria-hidden="true">{active ? (descending ? '↓' : '↑') : '↕'}</span>
        </button>
      </th>
    );
  }

  return (
    <div className="course-pref">
      <header className="course-pref-header">
        <div>
          <h1>과목 선호도 제출</h1>
          <p className="course-pref-description">
            {isYearTab
              ? (
                <>
                  {activeSemester ? `${activeSemester.year}년 전체 학기 중` : '활성 학기가 없어'} 담당 가능한 과목을 최대 5개 선택하세요. 학기별 선호 과목 배정이 어려울 때 대체 배정 후보로 활용됩니다.
                  <br />
                  선택 즉시 저장되며, 다시 클릭하면 해제됩니다.
                </>
              )
              : '담당을 희망하는 교과목을 1~6순위로 선택하세요. 왼쪽 목록에서 과목을 클릭하면 순위에 추가됩니다.'}
          </p>
          <label className="course-pref-semester-picker">
            조회 학기
            <select
              value={activeSemester?.id ?? ''}
              disabled={busy || activeSemesters.length === 0}
              onChange={(event) => {
                setSelectedSemesterId(Number(event.target.value));
                setViewMode('TERM');
                setMessage('');
              }}
            >
              {activeSemesters.length === 0 ? (
                <option value="">활성 학기 없음</option>
              ) : activeSemesters.map((semester) => (
                <option key={semester.id} value={semester.id}>
                  {semester.year}년 {SEMESTER_LABELS[semester.semester_] || semester.semester_}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <div className="course-pref-tabs" role="tablist" aria-label="선호도 종류">
        {[
          ['TERM', activeSemester ? `${activeSemester.year}년 ${SEMESTER_LABELS[activeSemester.semester_] || activeSemester.semester_} 선호도` : '학기 선호도'],
          ['YEAR', '연간 과목풀'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={viewMode === key}
            className={'course-pref-tab' + (viewMode === key ? ' active' : '')}
            disabled={busy}
            onClick={() => selectTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {message && <p className="course-pref-message" role="status">{message}</p>}
      {semesterError && <p role="status">{semesterError}</p>}

      <div className="course-pref-columns">
        <section>
          <div className="course-pref-list-header">
            <h2>
              교과목 목록 ({term ? '검색 ' + courses.length + '개 / ' : ''}전체 {masterCourses.length}개)
            </h2>
            <div className="course-pref-search">
              <img src={searchIcon} alt="" />
              <input
                type="search"
                aria-label="교과목 검색"
                placeholder="검색어를 입력해주세요."
                value={search}
                onChange={(event) => setSearch(event.target.value)}/>
            </div>
          </div>

          {!courses.length && <p>표시할 과목이 없습니다.</p>}
          <div className="course-pref-scroll-list" tabIndex={0} role="region" aria-label="교과목 목록">
            <table className="course-pref-table" aria-label="교과목 목록">
              <thead>
                <tr>
                  <th scope="col">교과목 코드</th>
                  {sortHeader('name', '교과목명')}
                  {sortHeader('grade', '학년')}
                  {sortHeader('credit', '학점', '학점-이론-실습')}
                  <th scope="col">선호도</th>
                  {sortHeader('category', '이수구분')}
                </tr>
              </thead>
              <tbody>
                {courses.map((course) => {
                  const rank = isYearTab ? 0 : rankByCourseId.get(course.id) ?? 0;
                  const inPool = poolIds.has(course.master_course_id);
                  const isSelected = rank > 0 || (isYearTab && inPool);
                  const isDisabled = isYearTab
                    ? busy || (!inPool && pools.length >= 5)
                    : busy || rank > 0 || ranked.length >= 6;
                  const isStarred = starredIds.has(course.master_course_id);
                  const { grade, category } = sortInfo.get(course.id) ?? {};

                  return (
                    <tr key={course.id} className={isSelected ? 'is-ranked' : ''}>
                      <td className="course-pref-code">{course.course_code}</td>
                      <td>
                        <button
                          type="button"
                          className="course-pref-course course-pref-name"
                          disabled={isDisabled}
                          onClick={() => clickCourse(course)}>
                          <strong>
                            {course.course_name}
                            {rank > 0 && <span className="course-pref-rank-label">{rank}순위</span>}
                            {isYearTab && inPool && <span className="course-pref-rank-label">선택됨</span>}
                          </strong>
                          {course.course_en_name && <small lang="en">{course.course_en_name}</small>}
                        </button>
                      </td>
                      <td>{Number.isFinite(grade) ? grade + '학년' : '—'}</td>
                      <td title="학점-이론-실습">{course.credit}-{course.lecture}-{course.practice}</td>
                      <td>
                        <button
                          type="button"
                          className={'course-pref-star' + (isStarred ? ' is-starred' : '')}
                          aria-label={course.course_name + ' 즐겨찾기'}
                          aria-pressed={isStarred}
                          disabled={busy}
                          onClick={() => toggleBookmark(course)}>
                          {isStarred ? '★' : '☆'}
                        </button>
                      </td>
                      <td>
                        <span className="course-pref-category" data-category={category}>
                          {categoryLabels[category] ?? '미분류'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {isYearTab ? (
          <section>
            <div className="course-pref-list-header">
              <h2>과목 풀 ({pools.length}/5)</h2>
            </div>

            {!pools.length && <p>왼쪽 목록에서 담당 가능한 과목을 선택해주세요.</p>}
            <ol className="course-pref-list course-pref-ranked-list">
              {pools.map((row) => {
                const master = row.master_course;

                return (
                  <li key={row.id}>
                    <div className="course-pref-ranked-course">
                      <strong>{master.course_name}</strong>
                      <small>
                        {master.course_code} ·{' '}
                        <span title="학점-이론-실습">
                          {master.credit}-{master.lecture}-{master.practice}
                        </span>
                      </small>
                    </div>
                    <button
                      type="button"
                      className="course-pref-remove"
                      aria-label={master.course_name + ' 과목 풀에서 삭제'}
                      disabled={busy}
                      onClick={() => togglePool({ master_course_id: master.id })}>
                      ×
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        ) : (
          <section>
            <p className="course-pref-quota-current">
              담당 시수: <strong>{currentQuotaText()}</strong>
              <small>제출할 때 수정하거나, 설정에서 바꿀 수 있습니다.</small>
            </p>

            <div className="course-pref-list-header">
              <h2>선호도 순위</h2>
            </div>

            {!ranked.length && <p>왼쪽 목록에서 과목을 선택해주세요.</p>}
            <ol className="course-pref-list course-pref-ranked-list">
              {ranked.map((course, index) => (
                <li key={course.id}>
                  <span className="course-pref-number">{index + 1}</span>
                  <div className="course-pref-ranked-course">
                    <strong>{course.course_name}</strong>
                    <small>
                      {course.course_code} · {categoryLabels[sortInfo.get(course.id)?.category] ?? '미분류'} ·{' '}
                      {Number.isFinite(sortInfo.get(course.id)?.grade) ? sortInfo.get(course.id).grade + '학년' : '—'} ·{' '}
                      <span title="학점-이론-실습">{course.credit}-{course.lecture}-{course.practice}</span>
                    </small>
                  </div>
                  <button
                    type="button"
                    className="course-pref-remove"
                    aria-label={course.course_name + ' 순위에서 삭제'}
                    disabled={busy}
                    onClick={() => removeRank(course.id)}>
                    ×
                  </button>
                </li>
              ))}
            </ol>

            <button
              type="button"
              className="course-pref-submit"
              disabled={busy || !semesterId || !ranked.length}
              onClick={openSubmitModal}>
              선호도 제출하기
            </button>

          </section>
        )}
      </div>
      {quotaModalOpen && (
        <div className="course-pref-modal-overlay">
          <div className="course-pref-modal" role="dialog" aria-modal="true" aria-labelledby="quota-modal-title">
            <h2 id="quota-modal-title">
              {activeSemester.year}년 {SEMESTER_LABELS[activeSemester.semester_] || activeSemester.semester_} 담당 시수
            </h2>
            <p className="course-pref-description">
              이번 학기에 담당할 시수를 입력해주세요. 아직 모르시면 모름을 선택하세요.
            </p>

            <div className="course-pref-quota">
              <input
                type="number"
                min="0"
                aria-label="담당 시수"
                value={quotaInputs[preferenceKey]?.value ?? ''}
                disabled={quotaInputs[preferenceKey]?.unknown}
                onChange={(event) => changeQuotaInput('value', event.target.value)}/>
              <select
                aria-label="담당 시수 단위"
                value={quotaInputs[preferenceKey]?.type ?? 'CREDIT'}
                disabled={quotaInputs[preferenceKey]?.unknown}
                onChange={(event) => changeQuotaInput('type', event.target.value)}>
                <option value="CREDIT">학점</option>
                <option value="HOUR">시간</option>
              </select>
              <label className="course-pref-quota-unknown">
                <input
                  type="checkbox"
                  checked={quotaInputs[preferenceKey]?.unknown ?? false}
                  onChange={(event) => changeQuotaInput('unknown', event.target.checked)}/>
                모름
              </label>
            </div>

            {quotaError && <p className="course-pref-modal-error" role="alert">{quotaError}</p>}

            <div className="course-pref-modal-actions">
              <button
                type="button"
                className="course-pref-modal-cancel"
                onClick={() => setQuotaModalOpen(false)}>
                취소
              </button>
              <button
                type="button"
                className="course-pref-quota-save"
                onClick={confirmSubmit}>
                제출
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
