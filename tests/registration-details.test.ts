import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {RegistrationDetails} from '../components/registration-details';
import type {RegistrationRequest} from '../types/onboarding';

const request:RegistrationRequest={id:'request',branchId:'dd',planId:null,name:'Member',phone:'+60 12 345 6789',email:'long-member-address@example.com',ic:'ID-123',dob:null,gender:'Other',address:'Apartment 123\nA long street address in Kuala Lumpur',emergencyName:'Emergency contact',emergencyPhone:'+60 12 987 6543',notes:'A long registration note. '.repeat(50),checkedInAt:'2026-10-24T00:00:00Z',status:'PENDING',memberId:null};
test('QR review preserves all personal fields and long values in labeled, wrapping detail rows',()=>{
 const html=renderToStaticMarkup(React.createElement(RegistrationDetails,{request}));
 assert.equal((html.match(/<dt>/g)||[]).length,9);
 assert.equal((html.match(/<dd>/g)||[]).length,9);
 for(const text of [request.email,request.phone,request.address,request.emergencyPhone,request.notes])assert.ok(html.includes(text));
 assert.match(html,/<dt>Date of birth<\/dt><dd>—<\/dd>/);
 assert.match(html,/class="detail-full"><dt>Address/);
 assert.match(html,/class="detail-full"><dt>Notes or Remarks/);
});
test('QR review safely renders submitted text as text',()=>{
 const html=renderToStaticMarkup(React.createElement(RegistrationDetails,{request:{...request,notes:'<script>alert(1)</script>'}}));
 assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));
});
test('QR review shows the uploaded member photo',()=>{
 const photo='data:image/jpeg;base64,/9j/2Q==';
 const html=renderToStaticMarkup(React.createElement(RegistrationDetails,{request:{...request,photo}}));
 assert.ok(html.includes(`src="${photo}"`));
 assert.ok(html.includes('alt="Photo of Member"'));
});
test('QR review shows the submitted signature and its medication and surgery answers',()=>{
 const html=renderToStaticMarkup(React.createElement(RegistrationDetails,{request:{
  ...request, signature: [[[20,30],[50,75]]],
  formAnswers: {age:20,relationshipStatus:'',health:{},healthDetails:'',referral:'Google',referralOther:'',medication:'Yes',medicationDetails:'Medication A',surgery:'No'},
 }}));
 assert.match(html, /aria-label="Signature of Member"/);
 assert.match(html, /points="20,30 50,75"/);
 assert.match(html, /<dt>Medication list<\/dt><dd>Medication A<\/dd>/);
 assert.match(html, /<dt>Have you had any surgery or operation\?<\/dt><dd>No<\/dd>/);
});
