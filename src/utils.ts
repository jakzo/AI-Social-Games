export const shuffle = <T>(arr: T[]): T[] => {
  const newArr = [...arr];
  for (let i = 0; i < newArr.length; i++) {
    const randomIndex = i + Math.floor(Math.random() * (newArr.length - i));
    [newArr[i], newArr[randomIndex]] = [newArr[randomIndex], newArr[i]];
  }
  return newArr;
};
