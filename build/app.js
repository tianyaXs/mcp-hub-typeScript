import React from 'react';
function MyButton({ title }) {
    return (React.createElement("button", null, title));
}
export default function MyApp() {
    return (React.createElement("div", null,
        React.createElement("h1", null, "\u6B22\u8FCE\u6765\u5230\u6211\u7684\u5E94\u7528"),
        React.createElement(MyButton, { title: "\u6211\u662F\u4E00\u4E2A\u6309\u94AE" })));
}
