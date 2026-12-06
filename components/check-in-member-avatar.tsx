'use client';

import {useState} from 'react';
import type {Member} from '@/types';

export function CheckInMemberAvatar({name,photo}:Pick<Member,'name'> & Partial<Pick<Member,'photo'>>) {
 const [failedPhoto,setFailedPhoto]=useState('');
 const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('');

 return <span className="avatar" aria-hidden="true">
  {photo && photo!==failedPhoto
   ? <img src={photo} alt="" onError={()=>setFailedPhoto(photo)}/>
   : initials}
 </span>;
}
