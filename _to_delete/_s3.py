def sub(f,a,b):
    s=open(f).read(); assert s.count(a)==1,(f,a,s.count(a)); open(f,'w').write(s.replace(a,b))
f='src/components/journal/JournalCards.tsx'
sub(f,'квадрат на четверть меньше карточки предложения;','карточка размером с обложку события;')
sub(f,'ring-offset-2 aspect-square w-[120px] shrink-0 snap-start lg:w-[156px]")}','ring-offset-2", ROW_COVER_CLASS)}')
s=open(f).read()
if 'import { ROW_COVER_CLASS }' not in s:
    sub(f,'\nimport ','\nimport { ROW_COVER_CLASS } from "@/components/events/rowCover";\nimport ') if s.count('\nimport ')==1 else open(f,'w').write(s.replace('\nimport ','\nimport { ROW_COVER_CLASS } from "@/components/events/rowCover";\nimport ',1))
sub('src/components/journal/BreakingNewsStories.tsx','с квадратными обложками','с портретными обложками')
