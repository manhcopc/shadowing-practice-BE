-- One transaction per lesson. Only the backend's service role may call this.
create or replace function public.publish_shadowing_lesson(topic jsonb, lesson jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  item public.passages;
begin
  select * into item from jsonb_populate_record(null::public.passages, lesson);
  if item.topic_id is distinct from topic->>'id' or item.audio_url is null
     or coalesce(jsonb_array_length(lesson->'sentences'), 0) < 1
     or exists (select 1 from jsonb_populate_recordset(null::public.sentences, lesson->'sentences') s
                where s.audio_url is null or s.duration_sec is null) then
    raise exception 'Incomplete lesson';
  end if;

  insert into public.topics (id,title,title_vi,description,icon,"order",is_active)
  select id,title,title_vi,description,icon,"order",true
  from jsonb_populate_record(null::public.topics, topic)
  on conflict (id) do nothing;

  insert into public.passages (id,topic_id,title,level,default_wpm,description,total_words,
    focus_skill,audio_url,duration_sec,is_published)
  values (item.id,item.topic_id,item.title,item.level,item.default_wpm,item.description,
    item.total_words,item.focus_skill,item.audio_url,item.duration_sec,true)
  on conflict (id) do update set topic_id=excluded.topic_id,title=excluded.title,
    level=excluded.level,default_wpm=excluded.default_wpm,description=excluded.description,
    total_words=excluded.total_words,focus_skill=excluded.focus_skill,audio_url=excluded.audio_url,
    duration_sec=excluded.duration_sec,is_published=true;

  delete from public.sentences where passage_id=item.id;
  insert into public.sentences (passage_id,"order",text,translation,word_count,audio_url,duration_sec)
  select item.id,s."order",s.text,s.translation,s.word_count,s.audio_url,s.duration_sec
    from jsonb_populate_recordset(null::public.sentences, lesson->'sentences') s;
end;
$$;
revoke all on function public.publish_shadowing_lesson(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.publish_shadowing_lesson(jsonb,jsonb) to service_role;
