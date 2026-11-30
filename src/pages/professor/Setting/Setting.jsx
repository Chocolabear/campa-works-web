import { useEffect, useState } from 'react';
import axios from 'axios';
import { latestActiveSemester } from '../../../utils/semester';
import './Setting.css';

export default function Setting() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [office, setOffice] = useState('');
  const [research, setResearch] = useState('');
  const [tel, setTel] = useState('');
  const [position, setPosition] = useState('PROFESSOR');
  const [isEdit, setIsEdit] = useState(false);
  const [initialData, setInitialData] = useState(null);
  const [quotaYear, setQuotaYear] = useState(null);
  const [semesterIds, setSemesterIds] = useState({});
  const [quotaRecords, setQuotaRecords] = useState({});
  const [firstQuota, setFirstQuota] = useState('');
  const [secondQuota, setSecondQuota] = useState('');

  const professorId = sessionStorage.getItem('professorId');

  useEffect(() => {
    const fetchData = async () => {
      try
      {
        const Profres = await axios.get('/api/professors/'+professorId);
        const data = Profres.data;

        setName(data.user?.username||'');
        setEmail(data.user?.email||'');
        setInitialData(data);
        setPassword('');
        setOffice(data.office||'');
        setResearch(data.research_field||'');
        setTel(data.tel||'');
        if(data.position) setPosition(data.position);

        const Semres = await axios.get('/api/semesters');
        const Quotares = await axios.get('/api/professor-quotas');
        const active = latestActiveSemester(Semres.data);

        if(active)
        {
          const first = Semres.data.find((s) => s.year === active.year && s.semester_ === 'FIRST');
          const second = Semres.data.find((s) => s.year === active.year && s.semester_ === 'SECOND');
          const myQuotas = Quotares.data.filter((q) => q.professor.id === Number(professorId));
          const firstRow = myQuotas.find((q) => q.semester.id === first?.id) || null;
          const secondRow = myQuotas.find((q) => q.semester.id === second?.id) || null;

          setQuotaYear(active.year);
          setSemesterIds({ FIRST: first?.id, SECOND: second?.id });
          setQuotaRecords({ FIRST: firstRow, SECOND: secondRow });
          setFirstQuota(firstRow ? String(firstRow.quota_value) : '');
          setSecondQuota(secondRow ? String(secondRow.quota_value) : '');
        }
      }

      catch (error)
      {
        console.error('Fetch professor error:', error);
      }
    };

    fetchData();
  }, [professorId]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if(!isEdit)
    {
      setIsEdit(true);
      return;
    }

    try
    {
      await axios.patch('/api/professors/'+professorId,
        {
          office,
          research_field: research,
          tel,
          position
        });

      if(password)
      {
        await axios.patch('/api/users/'+initialData.user.id,{password});
      }

      const newRecords = { ...quotaRecords };

      for (const [key, value] of [['FIRST', firstQuota], ['SECOND', secondQuota]])
      {
        if(value === '') continue;

        const quotaValue = Number(value);

        if(!Number.isInteger(quotaValue) || quotaValue < 0)
        {
          alert('담당 시수는 0 이상의 정수로 입력해주세요.');
          return;
        }

        const existing = quotaRecords[key];

        if(existing)
        {
          const Quotares = await axios.patch('/api/professor-quotas/'+existing.id,
            {
              quota_value: quotaValue,
            });
          newRecords[key] = Quotares.data;
        }
        else if(semesterIds[key])
        {
          const Quotares = await axios.post('/api/professor-quotas',
            {
              professor_id: Number(professorId),
              semester_id: semesterIds[key],
              quota_type: 'CREDIT',
              quota_value: quotaValue,
            });
          newRecords[key] = Quotares.data;
        }
      }

      setQuotaRecords(newRecords);
      alert('정보가 성공적으로 업데이트되었습니다.');
      setIsEdit(false);
      setPassword('');

      setInitialData((prev) => ({...prev, office, research_field: research, tel}));
    }

    catch (error)
    {
      console.error('Update professor error:', error);
      console.error('서버 응답:', error.response?.data);
      alert('정보 수정 중 오류가 발생했습니다.');
    }
  };

  const handleCancel = () => {
    if(initialData)
    {
      setOffice(initialData.office||'');
      setResearch(initialData.research_field||'');
      setTel(initialData.tel||'');
    }
    setFirstQuota(quotaRecords.FIRST ? String(quotaRecords.FIRST.quota_value) : '');
    setSecondQuota(quotaRecords.SECOND ? String(quotaRecords.SECOND.quota_value) : '');
    setPassword('');
    setIsEdit(false);
  };

  return(
    <div className="Container">
      <div className="Header">
        <h1 className="page_title">설정</h1>
      </div>    
      
      <form className="setting_form" onSubmit={handleSubmit}>
        <div className="setting_form_group">
          <label htmlFor="name">이름</label>
          <input
            type="text"
            id="name"
            className="setting_input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            disabled
          />
        </div>

        <div className="setting_form_group">
          <label htmlFor="email">이메일</label>
          <input
            type="email"
            id="email"
            className="setting_input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled
          />
        </div>

        <div className="setting_form_group">
          <label htmlFor="password">비밀번호</label>
          <input
            type="password"
            id="password"
            className="setting_input"
            value={isEdit ? password : '********'}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="변경할 때만 입력해주세요"

            disabled={!isEdit}
          />
        </div>
        
        <div className="setting_form_group">
          <label htmlFor="office">연구실</label>
          <input
            type="text"
            id="office"
            className="setting_input"
            value={office}
            onChange={(e) => setOffice(e.target.value)}
            placeholder="예: IT5-101"
            disabled={!isEdit}
          />
        </div>

        <div className="setting_form_group">
          <label htmlFor="research">연구분야</label>
          <input
            type="text"
            id="research"
            className="setting_input"
            value={research}
            onChange={(e) => setResearch(e.target.value)}
            placeholder="예: 인공지능, 데이터베이스"
            disabled={!isEdit}
          />
        </div>

        <div className="setting_form_group">
          <label htmlFor="tel">전화번호</label>
          <input
            type="text"
            id="tel"
            className="setting_input"
            value={tel}
            onChange={(e) => setTel(e.target.value)}
            placeholder="예: 053-950-0000"
            disabled={!isEdit}
          />
        </div>

        <div className="setting_form_group">
            <label>담당 시수{quotaYear && ' ('+quotaYear+'년)'}</label>
            <div className="quota_container">
                <div className="quota_input_group">
                    <span className="quota_label">1학기 - </span>
                    <input
                        type="number"
                        min="0"
                        className="setting_input quota_input"
                        value={firstQuota}
                        onChange={(e) => setFirstQuota(e.target.value)}
                        placeholder="미입력"
                        disabled={!isEdit}
                    />
                    <span className="quota_label">{quotaRecords.FIRST?.quota_type === 'HOUR' ? '시간' : '학점'}</span>
                </div>
                <div className="quota_input_group">
                    <span className="quota_label">2학기 - </span>
                    <input
                        type="number"
                        min="0"
                        className="setting_input quota_input"
                        value={secondQuota}
                        onChange={(e) => setSecondQuota(e.target.value)}
                        placeholder="미입력"
                        disabled={!isEdit}
                    />
                    <span className="quota_label">{quotaRecords.SECOND?.quota_type === 'HOUR' ? '시간' : '학점'}</span>
                </div>
            </div>
        </div>

        <div className="radio_group">
          <label className="radio_label">
          <input
            type="radio"
            name="position"
            checked={position === 'PROFESSOR'}
            value="PROFESSOR"
            onChange={(e) => setPosition(e.target.value)}
            disabled={!isEdit}
          />
          교수
          </label>
          <label className="radio_label">
          <input
            type="radio"
            name="position"
            checked={position === 'ASSISTANT'}
            value="ASSISTANT"
            onChange={(e) => setPosition(e.target.value)}
            disabled={!isEdit}
          />
          조교
          </label>
        </div>
        <div className='setting_btn_group'>
          <button type="submit" className={"setting_btn_submit" + (isEdit ? " edit":"")}>
            {isEdit?'정보 저장하기':'개인 정보 수정'}</button>
          {isEdit  && (<button type="button" className="setting_btn_cancel" onClick={handleCancel}>
            취소
          </button>)}
        </div>
      </form>
    </div>
  );
}
