export function assignOptionImages(
  imagesByOption: string[][],
  flatImages: string[],
): string[][] {
  const canMapByOption = imagesByOption.length > 0 && flatImages.length === imagesByOption.length;
  return imagesByOption.map((images, index) => {
    if (images.length > 0) return images;
    return canMapByOption ? [flatImages[index]] : [];
  });
}
